import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import type { CartLine } from '../../src/domain/cart';
import type { CheckoutSource } from '../../src/domain/checkout';
import type { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { PINK_LINES } from './checkout-flow';
import { renderApp } from './render-app';
import { seedPayment } from './seed-payment';

/** Un navegador con un pago en curso de esta tarjeta, abierto en `/pago/{id}` (o en otra ruta). */
export async function renderPayment(
  options: {
    cardLast4?: '4242' | '1111' | '0002' | '0000';
    lines?: CartLine[];
    source?: CheckoutSource;
    processingMs?: number;
    slowProcessingMs?: number;
    now?: () => number;
    path?: (transactionId: string) => string;
    timing?: Partial<typeof PAYMENT_TIMING>;
    storage?: MemoryStorage;
  } = {},
) {
  const storage = options.storage ?? memoryStorage();
  const now = options.now ?? Date.now;
  const storeApi = createFakeStoreApi({
    storage,
    latencyMs: 0,
    processingMs: options.processingMs ?? 0,
    slowProcessingMs: options.slowProcessingMs ?? 45_000,
    now,
  });
  const transaction = await seedPayment({
    storeApi,
    storage,
    cardLast4: options.cardLast4 ?? '4242',
    lines: options.lines ?? PINK_LINES,
    source: options.source,
    now: now(),
  });
  const path = (options.path ?? ((id: string) => `/pago/${id}`))(transaction.id);
  const app = renderApp({ path, storage, storeApi, now, timing: options.timing });
  return { ...app, transaction };
}
