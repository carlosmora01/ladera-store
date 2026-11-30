import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import { asDynamoBatch } from '../../../../../shared/adapters/out/dynamo-write-batch.cast.js';
import type { DynamoWriteBatch } from '../../../../../shared/adapters/out/dynamo.write-batch.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import { setAttributes } from '../../../../../shared/infrastructure/dynamodb/item-update.expression.js';
import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Condition, Item, Key } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import {
  TRANSACTION_WRITE_TAGS,
  type PendingCursor,
  type Placement,
  type StoredTransaction,
  type TransactionRepository,
} from '../../../application/ports/transaction-repository.port.js';
import type { Delivery } from '../../../domain/delivery.entity.js';
import type { Transaction, TransactionSnapshot } from '../../../domain/transaction.entity.js';
import {
  GATEWAY_CHECKED_AT,
  PENDING_INDEX_PARTITION,
  chargeKey,
  idempotencyKey,
  pendingIndexSortKey,
  referenceKey,
  transactionKey,
} from './checkout.keys.js';
import {
  epochSeconds,
  fromDeliveryItem,
  fromIdempotencyItem,
  fromLinkItem,
  fromTransactionItem,
  toChargeItem,
  toDeliveryItem,
  toIdempotencyItem,
  toReferenceItem,
  toTransactionItem,
} from './transaction.item-mapper.js';

const NOT_EXISTS: Condition = { expression: 'attribute_not_exists(#pk)', names: { '#pk': TABLE.pk } };

export class DynamoTransactionRepository implements TransactionRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  stagePlacement(batch: WriteBatch, { transaction, idempotency }: Placement): void {
    const dynamo = asDynamoBatch(batch);
    const snapshot = transaction.toSnapshot();
    dynamo.put(toTransactionItem(snapshot), {
      condition: NOT_EXISTS,
      tag: TRANSACTION_WRITE_TAGS.transaction,
    });
    dynamo.put(toReferenceItem(snapshot.reference, snapshot.id), {
      condition: NOT_EXISTS,
      tag: TRANSACTION_WRITE_TAGS.reference,
    });
    // Una clave vencida se puede volver a usar.
    dynamo.put(toIdempotencyItem({ ...idempotency, transactionId: snapshot.id }), {
      condition: {
        expression: 'attribute_not_exists(#pk) OR #expiresAt <= :now',
        names: { '#pk': TABLE.pk, '#expiresAt': TABLE.ttl },
        values: { ':now': epochSeconds(snapshot.createdAt) },
      },
      tag: TRANSACTION_WRITE_TAGS.idempotency,
    });
  }

  stageChargeRecorded(batch: WriteBatch, transaction: Transaction): void {
    const dynamo = asDynamoBatch(batch);
    const snapshot = transaction.toSnapshot();
    if (snapshot.chargeId === null)
      throw new Error('A recorded charge needs a transaction with a charge id.');
    stageVersionedUpdate(dynamo, snapshot, snapshot.version - 1);
    dynamo.put(toChargeItem(snapshot.chargeId, snapshot.id));
  }

  stageSettlement(
    batch: WriteBatch,
    input: { transaction: Transaction; expectedVersion: number; delivery?: Delivery },
  ): void {
    if (input.transaction.version <= input.expectedVersion)
      throw new RangeError('A settlement must carry a version above the expected one.');
    const dynamo = asDynamoBatch(batch);
    stageVersionedUpdate(dynamo, input.transaction.toSnapshot(), input.expectedVersion);
    if (input.delivery !== undefined) dynamo.put(toDeliveryItem(input.delivery.toSnapshot()));
  }

  async findById(id: string): Promise<StoredTransaction | null> {
    const key = transactionKey(id);
    const { Items } = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: '#pk = :pk',
        ExpressionAttributeNames: { '#pk': TABLE.pk },
        ExpressionAttributeValues: { ':pk': key[TABLE.pk] },
        ConsistentRead: true,
      }),
    );
    const items: Item[] = Items ?? [];
    const transaction = items.find((item) => item[TABLE.sk] === key[TABLE.sk]);
    if (transaction === undefined) return null;
    const delivery = items.find((item) => item[TABLE.sk] === 'DELIVERY');
    return {
      transaction: fromTransactionItem(transaction),
      delivery: delivery === undefined ? null : fromDeliveryItem(delivery),
    };
  }

  findByReference(reference: string): Promise<StoredTransaction | null> {
    return this.findLinked(referenceKey(reference));
  }

  findByChargeId(chargeId: string): Promise<StoredTransaction | null> {
    return this.findLinked(chargeKey(chargeId));
  }

  async findIdempotency(
    key: string,
    now: Date,
  ): Promise<{ requestHash: string; transactionId: string } | null> {
    const item = await this.getItem(idempotencyKey(key));
    return item === undefined ? null : fromIdempotencyItem(item, now);
  }

  async claimGatewayCheck(id: string, now: Date, minIntervalMs: number): Promise<boolean> {
    try {
      await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: transactionKey(id),
          UpdateExpression: 'SET #checked = :now',
          // La transacción tiene que existir.
          ConditionExpression:
            'attribute_exists(#pk) AND (attribute_not_exists(#checked) OR #checked <= :threshold)',
          ExpressionAttributeNames: { '#pk': TABLE.pk, '#checked': GATEWAY_CHECKED_AT },
          ExpressionAttributeValues: { ':now': now.getTime(), ':threshold': now.getTime() - minIntervalMs },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async listPending(createdBefore: Date, limit: number, after?: PendingCursor): Promise<Transaction[]> {
    if (limit < 1) return [];
    const { Items } = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: TABLE.gsi1,
        KeyConditionExpression: '#pk = :pending AND #sk < :cutoff',
        ExpressionAttributeNames: { '#pk': TABLE.gsi1pk, '#sk': TABLE.gsi1sk },
        ExpressionAttributeValues: {
          ':pending': PENDING_INDEX_PARTITION,
          ':cutoff': createdBefore.toISOString(),
        },
        ExclusiveStartKey:
          after === undefined
            ? undefined
            : {
                ...transactionKey(after.id),
                [TABLE.gsi1pk]: PENDING_INDEX_PARTITION,
                [TABLE.gsi1sk]: pendingIndexSortKey(after.createdAt, after.id),
              },
        ScanIndexForward: true,
        Limit: limit,
      }),
    );
    return (Items ?? []).map((item) => fromTransactionItem(item));
  }

  private async findLinked(key: Key): Promise<StoredTransaction | null> {
    const link = await this.getItem(key);
    return link === undefined ? null : this.findById(fromLinkItem(link));
  }

  private async getItem(key: Key): Promise<Item | undefined> {
    const { Item } = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: key, ConsistentRead: true }),
    );
    return Item;
  }
}

// Conserva `gatewayCheckedAt`, que se escribe aparte.
function stageVersionedUpdate(
  batch: DynamoWriteBatch,
  snapshot: TransactionSnapshot,
  expectedVersion: number,
): void {
  const item = toTransactionItem(snapshot);
  // Al resolverse, la transacción sale del índice de pendientes.
  const remove = TABLE.gsi1pk in item ? [] : [TABLE.gsi1pk, TABLE.gsi1sk];
  batch.update(transactionKey(snapshot.id), setAttributes(item, { remove }), {
    condition: {
      expression: '#version = :expectedVersion',
      names: { '#version': 'version' },
      values: { ':expectedVersion': expectedVersion },
    },
    tag: TRANSACTION_WRITE_TAGS.version,
  });
}
