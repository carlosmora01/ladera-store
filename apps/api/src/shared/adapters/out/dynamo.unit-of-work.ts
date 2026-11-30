import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import { TransactionCanceledException, type CancellationReason } from '@aws-sdk/client-dynamodb';
import {
  TransactWriteCommand,
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';

import { err, ok, type Result } from '../../domain/result.js';
import type { UnitOfWork, WriteBatch, WriteConflict } from '../../application/ports/unit-of-work.port.js';
import { TABLE, type Key } from '../../infrastructure/dynamodb/table.js';

/** Una expresión de DynamoDB con sus marcadores: `#nombre` para atributos y `:valor` para valores. */
export interface Expression {
  readonly expression: string;
  readonly names?: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
}
export type Condition = Expression;
export type UpdateSpec = Expression;

/** Con `condition`, `tag` es obligatorio: nombra el conflicto. */
export interface WriteOptions {
  readonly condition?: Condition;
  readonly tag?: string;
}

export interface DynamoUnitOfWorkOptions {
  /** Espera entre reintentos. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Azar para la espera, en [0, 1). */
  readonly random?: () => number;
}

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

interface StagedWrite {
  readonly request: TransactItem;
  readonly tag: string | undefined;
}

type Conflicts = WriteConflict['conflicts'][number][];

// Límite de operaciones de TransactWriteItems.
const MAX_WRITES = 100;
// Reintentos ante TransactionConflict y su espera aleatoria.
const MAX_RETRIES = 3;
const MIN_WAIT_MS = 20;
const MAX_WAIT_MS = 120;

export class DynamoWriteBatch implements WriteBatch {
  private readonly writes: StagedWrite[] = [];
  private readonly keys = new Set<string>();
  private committed = false;

  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
    private readonly sleep: (ms: number) => Promise<void>,
    private readonly random: () => number,
  ) {}

  put(item: Record<string, unknown>, options: WriteOptions = {}): void {
    const { condition } = options;
    this.stage(keyOf(item), options, {
      Put: {
        TableName: this.tableName,
        Item: { ...item },
        ...guardOf(condition),
        ...placeholdersOf([condition]),
      },
    });
  }

  update(key: Key, update: UpdateSpec, options: WriteOptions = {}): void {
    const { condition } = options;
    this.stage(key, options, {
      Update: {
        TableName: this.tableName,
        Key: keyOnly(key),
        UpdateExpression: update.expression,
        ...guardOf(condition),
        ...placeholdersOf([update, condition]),
      },
    });
  }

  delete(key: Key, options: WriteOptions = {}): void {
    const { condition } = options;
    this.stage(key, options, {
      Delete: {
        TableName: this.tableName,
        Key: keyOnly(key),
        ...guardOf(condition),
        ...placeholdersOf([condition]),
      },
    });
  }

  conditionCheck(key: Key, condition: Condition, tag: string): void {
    this.stage(
      key,
      { condition, tag },
      {
        ConditionCheck: {
          TableName: this.tableName,
          Key: keyOnly(key),
          ConditionExpression: condition.expression,
          ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
          ...placeholdersOf([condition]),
        },
      },
    );
  }

  async commit(): Promise<Result<void, WriteConflict>> {
    this.ensureOpen();
    this.committed = true;
    if (this.writes.length === 0) return ok(undefined);

    for (let retries = 0; ; retries += 1) {
      const outcome = await this.attempt();
      if (outcome !== 'contended') return outcome;
      if (retries === MAX_RETRIES)
        throw new Error(`DynamoDB still reports TransactionConflict after ${String(MAX_RETRIES)} retries.`);
      await this.sleep(MIN_WAIT_MS + Math.floor(this.random() * (MAX_WAIT_MS - MIN_WAIT_MS + 1)));
    }
  }

  // Ok, los conflictos de condición, o `contended` si DynamoDB respondió TransactionConflict.
  private async attempt(): Promise<Result<void, WriteConflict> | 'contended'> {
    try {
      await this.client.send(
        new TransactWriteCommand({ TransactItems: this.writes.map((write) => write.request) }),
      );
      return ok(undefined);
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      const reasons = error.CancellationReasons ?? [];
      const conflicts = this.conflictsIn(reasons);
      if (conflicts.length > 0) return err({ conflicts });
      if (reasons.some((reason) => reason.Code === 'TransactionConflict')) return 'contended';
      throw new Error(`DynamoDB cancelled the transaction (${codesOf(reasons)}).`, { cause: error });
    }
  }

  private stage(key: Key, options: WriteOptions, request: TransactItem): void {
    this.ensureOpen();
    if (options.condition !== undefined && options.tag === undefined)
      throw new Error('A conditional write needs a tag: it names the conflict when the condition fails.');
    if (this.writes.length === MAX_WRITES)
      throw new Error(`A write batch holds at most ${String(MAX_WRITES)} writes (TransactWriteItems limit).`);
    // El mensaje no lleva la llave: puede contener el correo del cliente.
    const id = JSON.stringify([key[TABLE.pk], key[TABLE.sk]]);
    if (this.keys.has(id))
      throw new Error(`A write batch cannot touch the same key twice (tag: ${options.tag ?? 'none'}).`);
    this.keys.add(id);
    this.writes.push({ request, tag: options.tag });
  }

  private conflictsIn(reasons: readonly CancellationReason[]): Conflicts {
    const conflicts: Conflicts = [];
    reasons.forEach((reason, index) => {
      if (reason.Code !== 'ConditionalCheckFailed') return;
      const tag = this.writes[index]?.tag ?? `write ${String(index)}`;
      // Los errores no pasan por el cliente de documentos: el ítem llega como AttributeValue.
      conflicts.push({ tag, current: reason.Item === undefined ? null : unmarshall(reason.Item) });
    });
    return conflicts;
  }

  private ensureOpen(): void {
    if (this.committed) throw new Error('This write batch was already committed: begin a new one.');
  }
}

export class DynamoUnitOfWork implements UnitOfWork {
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
    options: DynamoUnitOfWorkOptions = {},
  ) {
    this.sleep = options.sleep ?? ((ms) => delay(ms));
    this.random = options.random ?? Math.random;
  }

  begin(): DynamoWriteBatch {
    return new DynamoWriteBatch(this.client, this.tableName, this.sleep, this.random);
  }
}

/** El lote como lote de DynamoDB, para que un repositorio de DynamoDB prepare sus escrituras. */
export function asDynamoBatch(batch: WriteBatch): DynamoWriteBatch {
  if (batch instanceof DynamoWriteBatch) return batch;
  throw new TypeError(
    `Expected a DynamoDB write batch, got ${batch.constructor.name}: DynamoDB repositories only work with DynamoUnitOfWork.`,
  );
}

function keyOf(item: Readonly<Record<string, unknown>>): Key {
  const pk = item[TABLE.pk];
  const sk = item[TABLE.sk];
  if (typeof pk !== 'string' || typeof sk !== 'string')
    throw new Error(`An item needs string ${TABLE.pk} and ${TABLE.sk} attributes.`);
  return { [TABLE.pk]: pk, [TABLE.sk]: sk };
}

// Solo PK y SK: con otros atributos DynamoDB rechaza la llave.
function keyOnly(key: Key): Key {
  return { [TABLE.pk]: key[TABLE.pk], [TABLE.sk]: key[TABLE.sk] };
}

function guardOf(condition: Condition | undefined) {
  if (condition === undefined) return {};
  return {
    ConditionExpression: condition.expression,
    ReturnValuesOnConditionCheckFailure: 'ALL_OLD' as const,
  };
}

// Une los marcadores de la actualización y de la condición en los mapas únicos que pide DynamoDB.
function placeholdersOf(expressions: readonly (Expression | undefined)[]) {
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  for (const expression of expressions) {
    mergeInto(names, expression?.names);
    mergeInto(values, expression?.values);
  }
  // DynamoDB rechaza los mapas vacíos.
  return {
    ...(Object.keys(names).length > 0 ? { ExpressionAttributeNames: names } : {}),
    ...(Object.keys(values).length > 0 ? { ExpressionAttributeValues: values } : {}),
  };
}

function mergeInto<V>(target: Record<string, V>, source: Readonly<Record<string, V>> | undefined): void {
  for (const [placeholder, value] of Object.entries(source ?? {})) {
    if (Object.hasOwn(target, placeholder) && !isDeepStrictEqual(target[placeholder], value))
      throw new Error(`The placeholder ${placeholder} means different things in one write.`);
    target[placeholder] = value;
  }
}

function codesOf(reasons: readonly CancellationReason[]): string {
  return reasons.map((reason) => reason.Code ?? 'None').join(', ');
}
