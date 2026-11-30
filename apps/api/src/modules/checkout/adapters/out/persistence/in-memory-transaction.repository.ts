import { asInMemoryBatch } from '../../../../../shared/adapters/out/in-memory-write-batch.cast.js';
import type { InMemoryWriteBatch } from '../../../../../shared/adapters/out/in-memory.write-batch.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Item, Key } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import { TRANSACTION_WRITE_TAGS } from '../../../application/ports/transaction-repository.constants.js';
import type {
  PendingCursor,
  Placement,
  StoredTransaction,
  TransactionRepository,
} from '../../../application/ports/transaction-repository.port.js';
import type { Delivery } from '../../../domain/delivery.entity.js';
import type { Transaction } from '../../../domain/transaction.entity.js';
import type { TransactionSnapshot } from '../../../domain/transaction.types.js';
import { GATEWAY_CHECKED_AT, PENDING_INDEX_PARTITION } from './checkout-persistence.constants.js';
import type { LinkEntityType } from './checkout-persistence.types.js';
import {
  chargeKey,
  deliveryKey,
  flatKey,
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

/** Los mismos ítems y condiciones que DynamoDB, en un `Map`. */
export class InMemoryTransactionRepository implements TransactionRepository {
  constructor(private readonly store: Map<string, Item> = new Map()) {}

  stagePlacement(batch: WriteBatch, { transaction, idempotency }: Placement): void {
    const memory = asInMemoryBatch(batch);
    const snapshot = transaction.toSnapshot();
    const now = epochSeconds(snapshot.createdAt);
    this.stageCreate(
      memory,
      TRANSACTION_WRITE_TAGS.transaction,
      transactionKey(snapshot.id),
      toTransactionItem(snapshot),
    );
    this.stageCreate(
      memory,
      TRANSACTION_WRITE_TAGS.reference,
      referenceKey(snapshot.reference),
      toReferenceItem(snapshot.reference, snapshot.id),
    );
    // Una clave vencida se puede volver a usar.
    this.stageCreate(
      memory,
      TRANSACTION_WRITE_TAGS.idempotency,
      idempotencyKey(idempotency.key),
      toIdempotencyItem({ ...idempotency, transactionId: snapshot.id }),
      (existing) => {
        const expiresAt = existing[TABLE.ttl];
        return !(typeof expiresAt === 'number' && expiresAt <= now);
      },
    );
  }

  stageChargeRecorded(batch: WriteBatch, transaction: Transaction): void {
    const memory = asInMemoryBatch(batch);
    const snapshot = transaction.toSnapshot();
    if (snapshot.chargeId === null)
      throw new Error('A recorded charge needs a transaction with a charge id.');
    this.stageVersionedUpdate(memory, snapshot, snapshot.version - 1);
    this.stagePut(
      memory,
      'charge',
      chargeKey(snapshot.chargeId),
      toChargeItem(snapshot.chargeId, snapshot.id),
    );
  }

  stageSettlement(
    batch: WriteBatch,
    input: { transaction: Transaction; expectedVersion: number; delivery?: Delivery },
  ): void {
    if (input.transaction.version <= input.expectedVersion)
      throw new RangeError('A settlement must carry a version above the expected one.');
    const memory = asInMemoryBatch(batch);
    this.stageVersionedUpdate(memory, input.transaction.toSnapshot(), input.expectedVersion);
    if (input.delivery === undefined) return;
    const snapshot = input.delivery.toSnapshot();
    this.stagePut(memory, 'delivery', deliveryKey(snapshot.transactionId), toDeliveryItem(snapshot));
  }

  findById(id: string): Promise<StoredTransaction | null> {
    return Promise.resolve(this.load(id));
  }

  findByReference(reference: string): Promise<StoredTransaction | null> {
    return Promise.resolve(this.loadLinked(referenceKey(reference), ENTITY_TYPES.reference));
  }

  findByChargeId(chargeId: string): Promise<StoredTransaction | null> {
    return Promise.resolve(this.loadLinked(chargeKey(chargeId), ENTITY_TYPES.charge));
  }

  findIdempotency(key: string, now: Date): Promise<{ requestHash: string; transactionId: string } | null> {
    const item = this.store.get(flatKey(idempotencyKey(key)));
    return Promise.resolve(item === undefined ? null : fromIdempotencyItem(item, now));
  }

  claimGatewayCheck(id: string, now: Date, minIntervalMs: number): Promise<boolean> {
    const flat = flatKey(transactionKey(id));
    const item = this.store.get(flat);
    const last = item?.[GATEWAY_CHECKED_AT];
    if (item === undefined || (typeof last === 'number' && last > now.getTime() - minIntervalMs)) {
      return Promise.resolve(false);
    }
    this.store.set(flat, { ...item, [GATEWAY_CHECKED_AT]: now.getTime() });
    return Promise.resolve(true);
  }

  listPending(createdBefore: Date, limit: number, after?: PendingCursor): Promise<Transaction[]> {
    const cutoff = createdBefore.toISOString();
    const start = after === undefined ? '' : pendingIndexSortKey(after.createdAt, after.id);
    const pending = [...this.store.values()]
      .filter((item) => item[TABLE.gsi1pk] === PENDING_INDEX_PARTITION)
      .map((item) => ({ item, sortKey: String(item[TABLE.gsi1sk]) }))
      .filter(({ sortKey }) => sortKey < cutoff && sortKey > start)
      .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
      .slice(0, Math.max(0, limit));
    return Promise.resolve(pending.map(({ item }) => fromTransactionItem(item)));
  }

  private load(id: string): StoredTransaction | null {
    const item = this.store.get(flatKey(transactionKey(id)));
    if (item === undefined) return null;
    const delivery = this.store.get(flatKey(deliveryKey(id)));
    return {
      transaction: fromTransactionItem(item),
      delivery: delivery === undefined ? null : fromDeliveryItem(delivery),
    };
  }

  private loadLinked(key: Key, entityType: LinkEntityType): StoredTransaction | null {
    const link = this.store.get(flatKey(key));
    return link === undefined ? null : this.load(fromLinkItem(link, entityType));
  }

  /** Crear el ítem solo si no hay uno vigente (`isTaken`); si lo hay, el conflicto lleva ese ítem. */
  private stageCreate(
    batch: InMemoryWriteBatch,
    tag: string,
    key: Key,
    item: Item,
    isTaken: (existing: Item) => boolean = () => true,
  ): void {
    const flat = flatKey(key);
    batch.stage({
      key,
      tag,
      check: () => {
        const existing = this.store.get(flat);
        return existing !== undefined && isTaken(existing) ? existing : 'ok';
      },
      apply: () => {
        this.store.set(flat, structuredClone(item));
      },
    });
  }

  private stagePut(batch: InMemoryWriteBatch, tag: string, key: Key, item: Item): void {
    batch.stage({
      key,
      tag,
      check: () => 'ok',
      apply: () => {
        this.store.set(flatKey(key), structuredClone(item));
      },
    });
  }

  /** Reemplaza los atributos de la transacción si sigue en `expectedVersion`; conserva `gatewayCheckedAt`. */
  private stageVersionedUpdate(
    batch: InMemoryWriteBatch,
    snapshot: TransactionSnapshot,
    expectedVersion: number,
  ): void {
    const key = transactionKey(snapshot.id);
    const flat = flatKey(key);
    const item = toTransactionItem(snapshot);
    batch.stage({
      key,
      tag: TRANSACTION_WRITE_TAGS.version,
      check: () => {
        const existing = this.store.get(flat);
        return existing?.version === expectedVersion ? 'ok' : (existing ?? null);
      },
      apply: () => {
        const kept = Object.entries(this.store.get(flat) ?? {}).filter(
          ([attribute]) => attribute !== TABLE.gsi1pk && attribute !== TABLE.gsi1sk,
        );
        this.store.set(flat, { ...Object.fromEntries(kept), ...structuredClone(item) });
      },
    });
  }
}
