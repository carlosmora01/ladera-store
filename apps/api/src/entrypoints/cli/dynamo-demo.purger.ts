import { setTimeout as delay } from 'node:timers/promises';

import {
  BatchWriteCommand,
  QueryCommand,
  ScanCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import { PRODUCT_PARTITION } from '../../modules/catalog/adapters/out/persistence/catalog.constants.js';
import { PENDING_INDEX_PARTITION } from '../../modules/checkout/adapters/out/persistence/checkout-persistence.constants.js';
import { TABLE, type Key } from '../../shared/infrastructure/dynamodb/table.js';

// Límite de BatchWriteItem, y cuántas veces se reintentan los borrados que DynamoDB deja sin procesar.
const BATCH_SIZE = 25;
const WRITE_ATTEMPTS = 5;
const BASE_WAIT_MS = 50;

/** Recorre la tabla de una etapa para el comando de reinicio: lo corre quien opera, con sus credenciales. */
export class DynamoDemoPurger {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  /** Cuántas transacciones siguen PENDING, según el índice disperso GSI1. */
  async countPending(): Promise<number> {
    let count = 0;
    let startKey: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: TABLE.gsi1,
          KeyConditionExpression: '#pk = :pending',
          ExpressionAttributeNames: { '#pk': TABLE.gsi1pk },
          ExpressionAttributeValues: { ':pending': PENDING_INDEX_PARTITION },
          Select: 'COUNT',
          ExclusiveStartKey: startKey,
        }),
      );
      count += page.Count ?? 0;
      startKey = page.LastEvaluatedKey;
    } while (startKey !== undefined);
    return count;
  }

  /** Borra todo lo que no es un producto. Devuelve cuántos ítems borró. */
  async purge(): Promise<number> {
    let deleted = 0;
    let startKey: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new ScanCommand({
          TableName: this.tableName,
          ProjectionExpression: '#pk, #sk',
          ExpressionAttributeNames: { '#pk': TABLE.pk, '#sk': TABLE.sk },
          ExclusiveStartKey: startKey,
        }),
      );
      const keys = (page.Items ?? []).flatMap((item) => {
        const pk: unknown = item[TABLE.pk];
        const sk: unknown = item[TABLE.sk];
        return typeof pk === 'string' && typeof sk === 'string' && pk !== PRODUCT_PARTITION
          ? [{ [TABLE.pk]: pk, [TABLE.sk]: sk }]
          : [];
      });
      for (let start = 0; start < keys.length; start += BATCH_SIZE) {
        await this.deleteAll(keys.slice(start, start + BATCH_SIZE));
      }
      deleted += keys.length;
      startKey = page.LastEvaluatedKey;
    } while (startKey !== undefined);
    return deleted;
  }

  private async deleteAll(keys: readonly Key[]): Promise<void> {
    let pending: readonly Record<string, unknown>[] = keys.map((key) => ({ DeleteRequest: { Key: key } }));
    for (let attempt = 1; ; attempt += 1) {
      const { UnprocessedItems } = await this.client.send(
        new BatchWriteCommand({ RequestItems: { [this.tableName]: [...pending] } }),
      );
      pending = UnprocessedItems?.[this.tableName] ?? [];
      if (pending.length === 0) return;
      if (attempt === WRITE_ATTEMPTS)
        throw new Error(
          `DynamoDB left ${String(pending.length)} deletes unprocessed after ${String(WRITE_ATTEMPTS)} attempts.`,
        );
      await delay(BASE_WAIT_MS * 2 ** (attempt - 1));
    }
  }
}
