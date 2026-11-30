import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeCardSummary, makeCurrentPayment, makeTransaction } from './transaction-fixtures';
import { ACCEPTANCE, DELIVERY, PINK } from './checkout-flow';
import type { TestStore } from './test-store';

export { ACCEPTANCE as acceptance, DELIVERY as delivery, PINK };
export const GEISHA = 'geisha-narino';

export const card = makeCardSummary();
export const request = {
  items: [{ productId: PINK, quantity: 2 }],
  expectedTotalInCents: 14_790_000,
  customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
  shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
  payment: { cardToken: card.token, installments: 3, acceptanceToken: 'a', personalAuthToken: 'p' },
};
export const attemptStart = {
  key: 'key-1',
  fingerprint: 'abc',
  request,
  source: { type: 'cart' as const },
  card: { brand: card.brand, last4: card.last4 },
  createdAt: 1_000_000,
};

export function submit(store: TestStore, remember = false) {
  store.dispatch(
    checkoutActions.detailsSubmitted({ delivery: DELIVERY, card, acceptance: ACCEPTANCE, remember }),
  );
}

export function settle(store: TestStore, status: 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED') {
  const current = makeCurrentPayment();
  store.dispatch(paymentStarted(current));
  store.dispatch(
    paymentSettled({
      transaction: makeTransaction({ status }),
      settledAt: 5_000,
      source: current.source,
      items: current.items,
    }),
  );
}
