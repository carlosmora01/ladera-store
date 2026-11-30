import { randomBytes, randomUUID } from 'node:crypto';

import { GetCommand, PutCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

import {
  customerKey,
  flatKey,
} from '../../../../../../src/modules/checkout/adapters/out/persistence/checkout.keys.js';
import { DynamoCustomerRepository } from '../../../../../../src/modules/checkout/adapters/out/persistence/dynamo-customer.repository.js';
import { DynamoTransactionRepository } from '../../../../../../src/modules/checkout/adapters/out/persistence/dynamo-transaction.repository.js';
import { InMemoryCustomerRepository } from '../../../../../../src/modules/checkout/adapters/out/persistence/in-memory-customer.repository.js';
import { InMemoryTransactionRepository } from '../../../../../../src/modules/checkout/adapters/out/persistence/in-memory-transaction.repository.js';
import type { CustomerRepository } from '../../../../../../src/modules/checkout/application/ports/customer-repository.port.js';
import type {
  Placement,
  TransactionRepository,
} from '../../../../../../src/modules/checkout/application/ports/transaction-repository.port.js';
import { Delivery } from '../../../../../../src/modules/checkout/domain/delivery.entity.js';
import { Reference } from '../../../../../../src/modules/checkout/domain/reference.value-object.js';
import { REFERENCE_ALPHABET } from '../../../../../../src/modules/checkout/domain/reference.constants.js';
import { Transaction } from '../../../../../../src/modules/checkout/domain/transaction.entity.js';
import { DynamoUnitOfWork } from '../../../../../../src/shared/adapters/out/dynamo.unit-of-work.js';
import { InMemoryUnitOfWork } from '../../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import type {
  UnitOfWork,
  WriteConflict,
} from '../../../../../../src/shared/application/ports/unit-of-work.port.js';
import type { Result } from '../../../../../../src/shared/domain/result.js';
import type { Item, Key } from '../../../../../../src/shared/infrastructure/dynamodb/table.types.js';
import type { DynamoTable } from '../../../../../support/dynamo-table.js';
import { LATER, aCustomer, aQuote, aShippingAddress, unwrap } from '../../../domain/checkout.fixtures.js';

/** Cada implementación aporta sus repositorios sobre una misma unidad de trabajo y cómo mirar lo guardado. */
export interface CheckoutPersistenceFixture {
  readonly unitOfWork: UnitOfWork;
  readonly transactions: TransactionRepository;
  readonly customers: CustomerRepository;
  /** Todos los ítems guardados, como los ve el almacén. */
  storedItems(): Promise<readonly Item[]>;
  /** El ítem del cliente, o `null` si no existe. */
  readCustomer(email: string): Promise<Item | null>;
  /** El ítem con esa llave, o `null` si no existe. */
  readItem(key: Key): Promise<Item | null>;
  /** Guarda un ítem crudo de la transacción (no de un cliente), sin pasar por el repositorio. */
  putItem(item: Item): Promise<void>;
}

type Commit = Promise<Result<void, WriteConflict>>;

export const BASE_TIME = new Date('2026-12-01T15:00:00.000Z');
export const HOUR_MS = 3_600_000;

export function inMemoryPersistence(): CheckoutPersistenceFixture {
  const transactionStore = new Map<string, Item>();
  const customerStore = new Map<string, Item>();
  return {
    unitOfWork: new InMemoryUnitOfWork(),
    transactions: new InMemoryTransactionRepository(transactionStore),
    customers: new InMemoryCustomerRepository(customerStore),
    storedItems: () => Promise.resolve([...transactionStore.values(), ...customerStore.values()]),
    readCustomer: (email) => Promise.resolve(customerStore.get(flatKey(customerKey(email))) ?? null),
    readItem: (key) =>
      Promise.resolve(transactionStore.get(flatKey(key)) ?? customerStore.get(flatKey(key)) ?? null),
    putItem: (item) => {
      transactionStore.set(flatKey({ PK: String(item.PK), SK: String(item.SK) }), item);
      return Promise.resolve();
    },
  };
}

export function dynamoPersistence({ client, tableName }: DynamoTable): CheckoutPersistenceFixture {
  return {
    unitOfWork: new DynamoUnitOfWork(client, tableName),
    transactions: new DynamoTransactionRepository(client, tableName),
    customers: new DynamoCustomerRepository(),
    storedItems: async () => {
      const { Items } = await client.send(new ScanCommand({ TableName: tableName, ConsistentRead: true }));
      return Items ?? [];
    },
    readCustomer: async (email) => {
      const { Item } = await client.send(
        new GetCommand({ TableName: tableName, Key: customerKey(email), ConsistentRead: true }),
      );
      return Item ?? null;
    },
    readItem: async (key) => {
      const { Item } = await client.send(
        new GetCommand({ TableName: tableName, Key: key, ConsistentRead: true }),
      );
      return Item ?? null;
    },
    putItem: async (item) => {
      await client.send(new PutCommand({ TableName: tableName, Item: item }));
    },
  };
}

export function uniqueReference(): string {
  const symbols = Array.from(
    randomBytes(10),
    (byte) => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length] ?? '0',
  );
  return `LAD-${symbols.join('')}`;
}

/** Una transacción PENDING con id y referencia propios: las pruebas comparten tabla. */
export function aPlacedTransaction(
  options: { reference?: string; createdAt?: Date; id?: string } = {},
): Transaction {
  return unwrap(
    Transaction.place({
      id: options.id ?? randomUUID(),
      reference: unwrap(Reference.parse(options.reference ?? uniqueReference())),
      quote: aQuote(),
      customer: aCustomer(),
      shipping: aShippingAddress(),
      installments: 3,
      now: options.createdAt ?? BASE_TIME,
    }),
  );
}

export function anIdempotency(
  transaction: Transaction,
  options: { key?: string; lifetimeMs?: number } = {},
): Placement['idempotency'] {
  return {
    key: options.key ?? randomUUID(),
    requestHash: `hash-${transaction.id}`,
    expiresAt: new Date(transaction.createdAt.getTime() + (options.lifetimeMs ?? 24 * HOUR_MS)),
  };
}

export function aDelivery(transaction: Transaction): Delivery {
  return Delivery.schedule({
    id: `delivery-${transaction.id}`,
    transactionId: transaction.id,
    address: aShippingAddress(),
    approvedAt: LATER,
    status: 'PREPARING',
  });
}

/** El cambio que produce resolver la transacción; falla si no hay cambio. */
export function settled(
  transaction: Transaction,
  outcome: Parameters<Transaction['settle']>[0],
  at: Date = LATER,
): Transaction {
  const settlement = unwrap(transaction.settle(outcome, at));
  if (settlement.kind !== 'changed') throw new Error('Expected a changed settlement');
  return settlement.transaction;
}

/** Confirma el pedido con un solo lote, como lo hace el caso de uso. */
export function place(
  fixture: CheckoutPersistenceFixture,
  transaction: Transaction,
  idempotency: Placement['idempotency'] = anIdempotency(transaction),
): Commit {
  const batch = fixture.unitOfWork.begin();
  fixture.transactions.stagePlacement(batch, { transaction, idempotency });
  return batch.commit();
}

export function commitCharge(fixture: CheckoutPersistenceFixture, transaction: Transaction): Commit {
  const batch = fixture.unitOfWork.begin();
  fixture.transactions.stageChargeRecorded(batch, transaction);
  return batch.commit();
}

export function commitSettlement(
  fixture: CheckoutPersistenceFixture,
  transaction: Transaction,
  expectedVersion: number,
  delivery?: Delivery,
): Commit {
  const batch = fixture.unitOfWork.begin();
  fixture.transactions.stageSettlement(batch, {
    transaction,
    expectedVersion,
    ...(delivery === undefined ? {} : { delivery }),
  });
  return batch.commit();
}
