import { setTimeout as delay } from 'node:timers/promises';

import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import { asDynamoBatch } from '../../../../../shared/adapters/out/dynamo-write-batch.cast.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import { setAttributes } from '../../../../../shared/infrastructure/dynamodb/item-update.expression.js';
import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Key } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import type { ProductRepository } from '../../../application/ports/product-repository.port.js';
import { Product } from '../../../domain/product.entity.js';
import type { ProductSnapshot } from '../../../domain/product.types.js';
import type { StockLine } from '../../../domain/stock-line.types.js';
import { PRODUCT_PARTITION } from './catalog.constants.js';
import { productKey, stockTag } from './catalog.keys.js';
import {
  BATCH_GET_ATTEMPTS,
  BATCH_GET_BASE_WAIT_MS,
  BATCH_GET_LIMIT,
  STOCK_NAMES,
} from './dynamo-product.constants.js';
import { toProduct, toProductItem } from './product.item-mapper.js';

export class DynamoProductRepository implements ProductRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async list(): Promise<Product[]> {
    const products: Product[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const page = await this.client.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: '#pk = :pk',
          ExpressionAttributeNames: { '#pk': TABLE.pk },
          ExpressionAttributeValues: { ':pk': PRODUCT_PARTITION },
          ExclusiveStartKey: startKey,
        }),
      );
      products.push(...(page.Items ?? []).map(toProduct));
      startKey = page.LastEvaluatedKey;
    } while (startKey !== undefined);
    return products;
  }

  async findById(id: string): Promise<Product | null> {
    const { Item } = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: productKey(id) }),
    );
    return Item === undefined ? null : toProduct(Item);
  }

  async findByIds(ids: readonly string[]): Promise<Product[]> {
    const unique = [...new Set(ids)];
    const chunks: string[][] = [];
    for (let start = 0; start < unique.length; start += BATCH_GET_LIMIT)
      chunks.push(unique.slice(start, start + BATCH_GET_LIMIT));
    const items = await Promise.all(chunks.map((chunk) => this.batchGet(chunk.map(productKey))));
    return items.flat().map(toProduct);
  }

  stageReservation(batch: WriteBatch, lines: readonly StockLine[]): void {
    const dynamo = asDynamoBatch(batch);
    for (const { productId, quantity } of lines) {
      const values = { ':quantity': quantity, ':one': 1, ':entityType': ENTITY_TYPES.product };
      dynamo.update(
        productKey(productId),
        {
          expression:
            'SET #stock = #stock - :quantity, #version = #version + :one, #entityType = :entityType',
          names: STOCK_NAMES,
          values,
        },
        {
          condition: { expression: '#stock >= :quantity', names: STOCK_NAMES, values },
          tag: stockTag(productId),
        },
      );
    }
  }

  stageRelease(batch: WriteBatch, lines: readonly StockLine[]): void {
    const dynamo = asDynamoBatch(batch);
    for (const { productId, quantity } of lines) {
      dynamo.update(
        productKey(productId),
        {
          expression:
            'SET #stock = #stock + :quantity, #version = #version + :one, #entityType = :entityType',
          names: STOCK_NAMES,
          values: { ':quantity': quantity, ':one': 1, ':entityType': ENTITY_TYPES.product },
        },
        // Un café que no existe da conflicto.
        {
          condition: { expression: 'attribute_exists(#pk)', names: { '#pk': TABLE.pk } },
          tag: stockTag(productId),
        },
      );
    }
  }

  async seed(products: readonly ProductSnapshot[]): Promise<number> {
    const created = await Promise.all(products.map((product) => this.createIfMissing(product)));
    return created.filter(Boolean).length;
  }

  async restock(products: readonly ProductSnapshot[]): Promise<number> {
    await Promise.all(products.map((product) => this.client.send(this.overwrite(product))));
    return products.length;
  }

  private async createIfMissing(product: ProductSnapshot): Promise<boolean> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: toProductItem(Product.restore(product).toSnapshot()),
          ConditionExpression: 'attribute_not_exists(#pk)',
          ExpressionAttributeNames: { '#pk': TABLE.pk },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  // Escribe cada atributo de datos y sube la versión; si el café no existe, lo crea.
  private overwrite(product: ProductSnapshot): UpdateCommand {
    const item = toProductItem(Product.restore(product).toSnapshot());
    const data = Object.fromEntries(Object.entries(item).filter(([name]) => name !== 'version'));
    const { expression, names, values } = setAttributes(data);
    return new UpdateCommand({
      TableName: this.tableName,
      Key: productKey(product.id),
      UpdateExpression: `${expression}, #version = if_not_exists(#version, :zero) + :one`,
      ExpressionAttributeNames: { ...names, '#version': 'version' },
      ExpressionAttributeValues: { ...values, ':zero': 0, ':one': 1 },
    });
  }

  private async batchGet(keys: readonly Key[]): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let pending: readonly Record<string, unknown>[] = keys;
    for (let attempt = 1; ; attempt += 1) {
      const { Responses, UnprocessedKeys } = await this.client.send(
        new BatchGetCommand({ RequestItems: { [this.tableName]: { Keys: [...pending] } } }),
      );
      items.push(...(Responses?.[this.tableName] ?? []));
      pending = UnprocessedKeys?.[this.tableName]?.Keys ?? [];
      if (pending.length === 0) return items;
      if (attempt === BATCH_GET_ATTEMPTS)
        throw new Error(
          `DynamoDB left ${String(pending.length)} keys unprocessed after ${String(BATCH_GET_ATTEMPTS)} attempts.`,
        );
      await delay(BATCH_GET_BASE_WAIT_MS * 2 ** (attempt - 1));
    }
  }
}
