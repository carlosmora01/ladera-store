import { TransactionCanceledException, type CancellationReason } from '@aws-sdk/client-dynamodb';
import { TransactWriteCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';

import { err, ok, type Result } from '../../domain/result.js';
import type { WriteBatch, WriteConflict } from '../../application/ports/unit-of-work.port.js';
import { TABLE } from '../../infrastructure/dynamodb/table.constants.js';
import type { Condition, Key, UpdateSpec } from '../../infrastructure/dynamodb/table.types.js';
import { codesOf } from './dynamo-cancellation.format.js';
import { guardOf, keyOf, keyOnly, placeholdersOf } from './dynamo-transact-item.mapper.js';
import { MAX_RETRIES, MAX_WAIT_MS, MAX_WRITES, MIN_WAIT_MS } from './dynamo-write-batch.constants.js';
import type { Conflicts, StagedWrite, TransactItem, WriteOptions } from './dynamo-write-batch.types.js';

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
    // El mensaje lleva la etiqueta, no la llave.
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
