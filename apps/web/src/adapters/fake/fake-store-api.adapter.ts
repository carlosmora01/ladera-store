import type { OrderQuery, PlaceOrderRequest, Quote } from '../../domain/checkout';
import { fingerprintOf } from '../../domain/fingerprint';
import { newIdempotencyKey } from '../../domain/ids';
import { normalizeReference } from '../../domain/reference';
import type { Product } from '../../domain/catalog';
import type { Transaction } from '../../domain/transaction';
import type { KeyValueStorage } from '../../ports/key-value-storage.port';
import { ConnectionError, StoreApiError } from '../../ports/port.errors';
import type { PlacedOrder, StoreApi } from '../../ports/store-api.port';
import { memoryStorage } from '../storage/memory.storage';
import { FAKE_CATALOG } from './fake-catalog.seed';
import { fakeTokenLast4 } from './fake-payment-gateway.adapter';
import { freshLegalTerms } from './fake-legal-terms';
import { buildQuote } from './fake-quote.calculator';
import { fakeDbSchema, type FakeDb, type StoredTransaction } from './fake-store-db.schemas';
import { toTransaction } from './fake-transaction.mappers';

export const FAKE_DB_KEY = 'ladera-store:fake-db:v1';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export type FakeOperation =
  | 'listProducts'
  | 'getLegalTerms'
  | 'quoteOrder'
  | 'placeOrderBeforeCommit'
  | 'placeOrderAfterCommit'
  | 'getTransaction'
  | 'lookUpTransaction';

export interface FakeStoreApi extends StoreApi {
  failNext(operation: FakeOperation, times?: number): void;
  setPrice(productId: string, priceInCents: number): void;
  setStock(productId: string, stock: number): void;
  transactions(): readonly Transaction[];
  reset(): void;
}

export interface FakeStoreApiOptions {
  storage?: KeyValueStorage;
  latencyMs?: number;
  processingMs?: number;
  slowProcessingMs?: number;
  now?: () => number;
  random?: () => number;
  stock?: Partial<Record<string, number>>;
}

export function createFakeStoreApi(options: FakeStoreApiOptions = {}): FakeStoreApi {
  const {
    storage = memoryStorage(),
    latencyMs = 300,
    processingMs = 2_600,
    slowProcessingMs = 45_000,
    now = Date.now,
    random = Math.random,
    stock: initialStock = {},
  } = options;
  const failures = new Map<FakeOperation, number>();

  /** Espera la latencia; con la señal abortada, falla como una red cortada. */
  const pause = async (signal?: AbortSignal): Promise<void> => {
    if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
    if (signal?.aborted) throw new ConnectionError('network');
  };

  const failIfScheduled = (operation: FakeOperation): void => {
    const left = failures.get(operation) ?? 0;
    if (left <= 0) return;
    failures.set(operation, left - 1);
    throw new ConnectionError('network');
  };

  const pickChars = (alphabet: string, length: number): string =>
    Array.from({ length }, () => alphabet.charAt(Math.floor(random() * alphabet.length))).join('');
  const newId = (): string =>
    newIdempotencyKey((length) => Uint8Array.from({ length }, () => Math.floor(random() * 256)));

  const seedDb = (): FakeDb => ({
    stock: Object.fromEntries(
      FAKE_CATALOG.map((product) => [product.id, initialStock[product.id] ?? product.stock]),
    ),
    prices: Object.fromEntries(FAKE_CATALOG.map((product) => [product.id, product.priceInCents])),
    transactions: [],
    idempotency: {},
  });

  const save = (db: FakeDb): void => {
    storage.set(FAKE_DB_KEY, JSON.stringify(db));
  };

  const readDb = (): FakeDb => {
    const raw = storage.get(FAKE_DB_KEY);
    if (raw === null) return seedDb();
    try {
      const json: unknown = JSON.parse(raw);
      const parsed = fakeDbSchema.safeParse(json);
      return parsed.success ? parsed.data : seedDb();
    } catch {
      return seedDb();
    }
  };

  // Al leer, un pago que ya cumplió su tiempo se resuelve; si no se aprobó, devuelve el stock.
  const settleDue = (db: FakeDb): boolean => {
    let changed = false;
    for (const transaction of db.transactions) {
      if (transaction.status !== 'PENDING' || now() < transaction.settleAt) continue;
      transaction.status = transaction.outcome;
      changed = true;
      if (transaction.outcome === 'APPROVED') continue;
      for (const line of transaction.lines) {
        db.stock[line.productId] = (db.stock[line.productId] ?? 0) + line.quantity;
      }
    }
    return changed;
  };

  const load = (): FakeDb => {
    const db = readDb();
    if (settleDue(db)) save(db);
    return db;
  };

  const productsOf = (db: FakeDb): Product[] =>
    FAKE_CATALOG.map((product) => ({
      ...product,
      stock: db.stock[product.id] ?? 0,
      priceInCents: db.prices[product.id] ?? product.priceInCents,
    }));

  // El resultado sale del token de la tarjeta, como en el doble del backend.
  const outcomeFor = (token: string): { outcome: StoredTransaction['outcome']; delayMs: number } => {
    switch (fakeTokenLast4(token)) {
      case '4242':
      case '0297':
        return { outcome: 'APPROVED', delayMs: processingMs };
      case '1111':
        return { outcome: 'DECLINED', delayMs: processingMs };
      case '0002':
        return { outcome: 'APPROVED', delayMs: slowProcessingMs };
      default:
        return { outcome: 'ERROR', delayMs: processingMs };
    }
  };

  const notFound = () => new StoreApiError('TRANSACTION_NOT_FOUND', 404);

  const create = (db: FakeDb, request: PlaceOrderRequest, quote: Quote): StoredTransaction => {
    for (const line of quote.lines) {
      db.stock[line.productId] = (db.stock[line.productId] ?? 0) - line.quantity;
    }
    const createdAt = now();
    const { outcome, delayMs } = outcomeFor(request.payment.cardToken);
    const stored: StoredTransaction = {
      id: newId(),
      reference: `LAD-${pickChars(CROCKFORD, 10)}`,
      createdAt: new Date(createdAt).toISOString(),
      status: 'PENDING',
      outcome,
      settleAt: createdAt + delayMs,
      lines: quote.lines.map((line) => ({ ...line })),
      bags: quote.bags,
      totalInCents: quote.totalInCents,
      installments: request.payment.installments,
      customer: {
        email: request.customer.email.trim().toLowerCase(),
        fullName: request.customer.fullName.trim(),
      },
      shipping: {
        address: request.shipping.address,
        addressDetail: request.shipping.addressDetail ?? null,
        city: request.shipping.city,
        region: request.shipping.region,
      },
    };
    db.transactions.push(stored);
    return stored;
  };

  return {
    failNext(operation, times = 1) {
      failures.set(operation, (failures.get(operation) ?? 0) + times);
    },

    setPrice(productId, priceInCents) {
      const db = load();
      db.prices[productId] = priceInCents;
      save(db);
    },

    setStock(productId, stock) {
      const db = load();
      db.stock[productId] = stock;
      save(db);
    },

    transactions: () => load().transactions.map((stored) => toTransaction(stored, 'owner')),

    reset() {
      storage.remove(FAKE_DB_KEY);
    },

    async listProducts(signal) {
      await pause(signal);
      failIfScheduled('listProducts');
      return productsOf(load());
    },

    async getLegalTerms(signal) {
      await pause(signal);
      failIfScheduled('getLegalTerms');
      return freshLegalTerms(pickChars);
    },

    async quoteOrder(items, signal) {
      await pause(signal);
      failIfScheduled('quoteOrder');
      return buildQuote(productsOf(load()), items);
    },

    async placeOrder(request, idempotencyKey, signal): Promise<PlacedOrder> {
      await pause(signal);
      failIfScheduled('placeOrderBeforeCommit');
      if (idempotencyKey.trim() === '') throw new StoreApiError('IDEMPOTENCY_KEY_REQUIRED', 400);

      // La clave se revisa antes de cotizar.
      const db = load();
      const fingerprint = fingerprintOf(request);
      const known = db.idempotency[idempotencyKey];
      if (known) {
        if (known.fingerprint !== fingerprint) throw new StoreApiError('IDEMPOTENCY_KEY_REUSED', 422);
        const original = db.transactions.find((stored) => stored.id === known.transactionId);
        if (!original) throw notFound();
        return { transaction: toTransaction(original, 'owner'), replayed: true };
      }

      const quote = buildQuote(productsOf(db), request.items);
      if (quote.totalInCents !== request.expectedTotalInCents) {
        throw new StoreApiError('AMOUNT_MISMATCH', 409, { quote });
      }
      const stored = create(db, request, quote);
      db.idempotency[idempotencyKey] = { fingerprint, transactionId: stored.id };
      save(db);
      failIfScheduled('placeOrderAfterCommit');
      return { transaction: toTransaction(stored, 'owner'), replayed: false };
    },

    async getTransaction(transactionId, signal) {
      await pause(signal);
      failIfScheduled('getTransaction');
      const stored = load().transactions.find((candidate) => candidate.id === transactionId);
      if (!stored) throw notFound();
      return toTransaction(stored, 'public');
    },

    async lookUpTransaction(query: OrderQuery, signal) {
      await pause(signal);
      failIfScheduled('lookUpTransaction');
      const reference = normalizeReference(query.reference);
      const email = query.email.trim().toLowerCase();
      const stored = load().transactions.find(
        (candidate) => candidate.reference === reference && candidate.customer.email === email,
      );
      if (!stored) throw notFound();
      return toTransaction(stored, 'owner');
    },
  };
}
