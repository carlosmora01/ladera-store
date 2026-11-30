import type { Acceptance } from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';
import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeCardSummary, makeCurrentPayment, makeTransaction } from './transaction-fixtures';
import type { TestStore } from './test-store';

export const PINK = 'pink-bourbon-huila';
export const GEISHA = 'geisha-narino';

export const delivery: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@correo.com',
  phone: '3112345678',
  address: 'Calle 10 # 5-20',
  addressDetail: '',
  city: 'Medellín',
  region: 'Antioquia',
};
export const acceptance: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};
export const card = makeCardSummary();
export const request = {
  items: [{ productId: PINK, quantity: 2 }],
  expectedTotalInCents: 14_790_000,
  customer: { fullName: 'Ana Gómez', email: 'ana@correo.com', phone: '3112345678' },
  shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
  payment: { cardToken: card.token, installments: 3, acceptanceToken: 'a', personalAuthToken: 'p' },
};
export const attemptStart = {
  key: 'key-1',
  fingerprint: 'abc',
  request,
  source: { type: 'cart' as const },
  card: { brand: card.brand, last4: card.last4 },
};

export function submit(store: TestStore, remember = false) {
  store.dispatch(checkoutActions.detailsSubmitted({ delivery, card, acceptance, remember }));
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
