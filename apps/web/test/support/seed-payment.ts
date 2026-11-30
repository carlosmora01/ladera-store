import type { FakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import type { MemoryStorage } from '../../src/adapters/storage/memory.storage';
import type { CartLine } from '../../src/domain/cart';
import type { CheckoutSource } from '../../src/domain/checkout';
import { newIdempotencyKey } from '../../src/domain/ids';
import type { Transaction } from '../../src/domain/transaction';
import { paymentStarted, type CurrentPayment } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { requestFor } from './fake-store-harness';
import { saveSeed } from './progress-seeds';

/**
 * Crea la transacción directamente en el doble del API y guarda el progreso de un navegador que ya la tenía en curso,
 * sin pasar por el resumen. Con una compra desde el carrito, el carrito guarda las mismas líneas.
 */
export async function seedPayment(options: {
  storeApi: FakeStoreApi;
  storage: MemoryStorage;
  cardLast4: '4242' | '1111' | '0002' | '0000';
  lines: CartLine[];
  source?: CheckoutSource;
  now: number;
}): Promise<Transaction> {
  const { storeApi, storage, cardLast4, lines, source = { type: 'cart' }, now } = options;
  const request = await requestFor(storeApi, lines, `tok_fake_seed0000_${cardLast4}`);
  const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());
  const current: CurrentPayment = {
    transactionId: transaction.id,
    reference: transaction.reference,
    email: request.customer.email,
    startedAt: now,
    source,
    items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
    card: { brand: 'VISA', last4: cardLast4 },
  };
  saveSeed(storage, now, [
    ...(source.type === 'cart' ? lines.map((line) => cartActions.itemAdded({ ...line, stock: 5 })) : []),
    checkoutActions.started(source),
    paymentStarted(current),
  ]);
  return transaction;
}
