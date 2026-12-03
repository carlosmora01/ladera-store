import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { orderActions } from '../../src/store/order.slice';
import { ACCEPTANCE, DELIVERY, PINK, prepareCheckout, usableCard } from './checkout-flow';
import { makeTestStore, TEST_NOW, type TestStore } from './test-store';
import { makeCurrentPayment, makeTransaction } from './transaction-fixtures';

export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('An object was expected');
  return Object.fromEntries(Object.entries(value));
}

export const attemptStart = (store: TestStore) => {
  const lines = [{ productId: PINK, quantity: 2 }];
  const request = {
    items: lines,
    expectedTotalInCents: 17_374_000,
    customer: { fullName: DELIVERY.fullName, email: DELIVERY.email, phone: DELIVERY.phone },
    shipping: { address: DELIVERY.address, city: DELIVERY.city, region: DELIVERY.region },
    payment: {
      cardToken: usableCard().token,
      installments: 3,
      acceptanceToken: ACCEPTANCE.acceptanceToken,
      personalAuthToken: ACCEPTANCE.personalAuthToken,
    },
  };
  store.dispatch(
    checkoutActions.attemptStarted({
      key: 'key-1',
      fingerprint: 'abc',
      request,
      source: { type: 'cart' },
      card: { brand: 'VISA', last4: '4242' },
      createdAt: TEST_NOW,
    }),
  );
};

/** Un store con algo en cada parte que se guarda. */
export async function fillEverything(options: { remember?: boolean } = {}) {
  const made = makeTestStore();
  const { store } = made;
  await prepareCheckout(store, { remember: options.remember ?? false });
  const settled = makeCurrentPayment({ transactionId: 'old-payment', reference: 'LAD-0000000001' });
  store.dispatch(paymentStarted(settled));
  store.dispatch(
    paymentSettled({
      transaction: makeTransaction({ id: 'old-payment', status: 'APPROVED' }),
      settledAt: TEST_NOW - 1_000,
      source: settled.source,
      items: settled.items,
    }),
  );
  store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
  store.dispatch(
    checkoutActions.detailsSubmitted({
      delivery: DELIVERY,
      card: usableCard(),
      acceptance: ACCEPTANCE,
      remember: options.remember ?? false,
    }),
  );
  attemptStart(store);
  store.dispatch(paymentStarted(makeCurrentPayment({ startedAt: TEST_NOW })));
  store.dispatch(orderActions.queryChanged({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }));
  return made;
}
