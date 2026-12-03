import { randomUUID } from 'node:crypto';

import { CATALOG_SEED } from '../../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import { InMemoryProductRepository } from '../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { InMemoryCustomerRepository } from '../../../../src/modules/checkout/adapters/out/persistence/in-memory-customer.repository.js';
import { InMemoryTransactionRepository } from '../../../../src/modules/checkout/adapters/out/persistence/in-memory-transaction.repository.js';
import type { ProductCatalog } from '../../../../src/modules/checkout/application/ports/product-catalog.port.js';
import type { TransactionRepository } from '../../../../src/modules/checkout/application/ports/transaction-repository.port.js';
import type { ReferenceGenerator } from '../../../../src/modules/checkout/application/ports/reference-generator.port.js';
import type { PlaceOrderInput } from '../../../../src/modules/checkout/application/use-cases/place-order.types.js';
import { buildCheckoutUseCases } from '../../../../src/modules/checkout/checkout.wiring.js';
import { buildCatalogUseCases } from '../../../../src/modules/catalog/catalog.wiring.js';
import {
  productCatalogOver,
  stockReservationsOver,
} from '../../../../src/composition/checkout-catalog.bridge.js';
import { InMemoryUnitOfWork } from '../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { NodeHasher } from '../../../../src/shared/adapters/out/node.hasher.js';
import type { Item } from '../../../../src/shared/infrastructure/dynamodb/table.types.js';
import { FixedClock } from '../../../support/fixed.clock.js';
import { MemoryLogger } from '../../../support/memory.logger.js';
import { MemoryNotifier } from '../../../support/memory.notifier.js';
import { ScriptedPaymentGateway } from '../../../support/scripted-payment-gateway.js';
import { SequentialIdGenerator } from '../../../support/sequential-ids.js';
import { SequentialReferenceGenerator } from '../../../support/sequential-references.js';

export const PINK_BOURBON = 'pink-bourbon-huila';
export const GEISHA = 'geisha-narino';
export const CATURRA = 'caturra-natural-cauca';
export const CARD_TOKEN = 'tok_test_do_not_store_4242';
export const START = new Date('2026-12-01T15:00:00.000Z');

export interface HarnessOptions {
  /** El stock inicial de los cafés que no son el de la semilla. */
  readonly stock?: Readonly<Record<string, number>>;
  readonly references?: ReferenceGenerator;
  /** Cambia lo que ve el catálogo al cotizar, para provocar que el stock cambie entre la cotización y la escritura. */
  readonly decorateCatalog?: (catalog: ProductCatalog) => ProductCatalog;
  /** Cambia lo que ven los casos de uso del repositorio, para provocar lecturas viejas. */
  readonly decorateTransactions?: (repository: TransactionRepository) => TransactionRepository;
}

/** El checkout completo en memoria, con el catálogo real y dobles para la pasarela, el reloj y los avisos. */
export async function setUpCheckout(options: HarnessOptions = {}) {
  const clock = new FixedClock(START);
  const logger = new MemoryLogger();
  const notifier = new MemoryNotifier();
  const gateway = new ScriptedPaymentGateway();
  const products = new InMemoryProductRepository();
  await products.seed(
    CATALOG_SEED.map((product) => ({ ...product, stock: options.stock?.[product.id] ?? product.stock })),
  );
  const catalog = buildCatalogUseCases({ productRepository: products });
  const transactionStore = new Map<string, Item>();
  const customerStore = new Map<string, Item>();
  const transactions = new InMemoryTransactionRepository(transactionStore);
  const productCatalog = productCatalogOver(catalog);

  const checkout = buildCheckoutUseCases({
    transactionRepository: options.decorateTransactions?.(transactions) ?? transactions,
    customerRepository: new InMemoryCustomerRepository(customerStore),
    referenceGenerator: options.references ?? new SequentialReferenceGenerator(),
    productCatalog: options.decorateCatalog?.(productCatalog) ?? productCatalog,
    stockReservations: stockReservationsOver(catalog),
    paymentGateway: gateway,
    notifier,
    unitOfWork: new InMemoryUnitOfWork(),
    clock,
    ids: new SequentialIdGenerator('tx'),
    hasher: new NodeHasher(),
    logger,
  });

  return {
    ...checkout,
    gateway,
    clock,
    logger,
    notifier,
    transactions,
    transactionStore,
    customerStore,
    stockOf: async (productId: string): Promise<number | undefined> =>
      (await products.findById(productId))?.stock,
  };
}

export type CheckoutHarness = Awaited<ReturnType<typeof setUpCheckout>>;

/** 2 Geisha: 2 × 96.000 más tarifa base y envío. */
export const GEISHA_ORDER_TOTAL = 2 * 9_600_000 + 3_648_000 + 290_000 + 900_000;

export function anOrder(overrides: Partial<PlaceOrderInput> = {}): PlaceOrderInput {
  return {
    idempotencyKey: randomUUID(),
    items: [{ productId: GEISHA, quantity: 2 }],
    expectedTotalInCents: GEISHA_ORDER_TOTAL,
    customer: { fullName: 'Ana María Torres', email: 'Ana@Example.com', phone: '3001234567' },
    shipping: {
      address: 'Carrera 7 # 71-21',
      addressDetail: 'Torre B, apto 502',
      city: 'Bogotá',
      region: 'Bogotá D. C.',
    },
    payment: {
      cardToken: CARD_TOKEN,
      installments: 3,
      acceptanceToken: 'acceptance-token',
      personalAuthToken: 'personal-auth-token',
    },
    ...overrides,
  };
}
