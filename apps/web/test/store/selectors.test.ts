import { describe, expect, it } from '@jest/globals';

import type { Acceptance } from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';
import { api } from '../../src/store/api';
import { paymentRequested, paymentStarted } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { orderActions } from '../../src/store/order.slice';
import {
  selectCartCount,
  selectCartLines,
  selectCheckoutLines,
  selectCheckoutReady,
  selectCurrentPayment,
  selectInFlightAttempt,
  selectHasPendingPayment,
  selectInCart,
  selectPricedCart,
  selectPricedCheckout,
  selectProductById,
  selectProducts,
} from '../../src/store/selectors';
import { makeCardSummary, makeCurrentPayment } from '../support/transaction-fixtures';
import { makeTestStore, type TestStore } from '../support/test-store';

const PINK = 'pink-bourbon-huila';
const GEISHA = 'geisha-narino';
const NOW = 5_000_000;

const delivery: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '3112345678',
  address: 'Calle 10 # 5-20',
  addressDetail: '',
  city: 'Medellín',
  region: 'Antioquia',
};
const acceptance: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};

const loadCatalog = (store: TestStore) => store.dispatch(api.endpoints.listProducts.initiate());

describe('catalog selectors', () => {
  it('has no products until the catalog arrives, and the same empty list every time', async () => {
    const { store } = makeTestStore();
    const empty = selectProducts(store.getState());

    expect(empty).toEqual([]);
    expect(selectProducts(store.getState())).toBe(empty);

    await loadCatalog(store);
    expect(selectProducts(store.getState())).toHaveLength(6);
    expect(selectProductById(store.getState(), GEISHA)?.name).toBe('Geisha');
    expect(selectProductById(store.getState(), 'gone-coffee')).toBeUndefined();
  });
});

describe('cart selectors', () => {
  it('selectPricedCart prices 2 Pink Bourbon at 13 600 000 cents', async () => {
    const { store } = makeTestStore();
    await loadCatalog(store);
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(cartActions.itemAdded({ productId: 'gone-coffee', quantity: 1, stock: 5 }));

    const priced = selectPricedCart(store.getState());

    expect(priced).toHaveLength(1);
    expect(priced[0]).toMatchObject({ productId: PINK, quantity: 2, lineTotalInCents: 13_600_000 });
    expect(selectPricedCart(store.getState())).toBe(priced);
  });

  it('counts the bags and the units of one coffee', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(cartActions.itemAdded({ productId: GEISHA, quantity: 1, stock: 3 }));

    expect(selectCartLines(store.getState())).toHaveLength(2);
    expect(selectCartCount(store.getState())).toBe(3);
    expect(selectInCart(store.getState(), PINK)).toBe(2);
    expect(selectInCart(store.getState(), 'gone-coffee')).toBe(0);
  });
});

describe('checkout selectors', () => {
  it('selectCheckoutLines is the direct line for a direct purchase', async () => {
    const { store } = makeTestStore();
    await loadCatalog(store);
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    expect(selectCheckoutLines(store.getState())).toEqual([{ productId: PINK, quantity: 1 }]);

    store.dispatch(checkoutActions.started({ type: 'direct', productId: GEISHA, quantity: 2 }));

    expect(selectCheckoutLines(store.getState())).toEqual([{ productId: GEISHA, quantity: 2 }]);
    expect(selectPricedCheckout(store.getState())).toMatchObject([
      { productId: GEISHA, quantity: 2, lineTotalInCents: 19_200_000 },
    ]);
  });

  it('selectCheckoutLines is the cart for a cart purchase', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));
    store.dispatch(checkoutActions.started({ type: 'cart' }));

    expect(selectCheckoutLines(store.getState())).toBe(selectCartLines(store.getState()));
  });

  it('selectCheckoutReady needs the delivery, a usable card and the acceptance', () => {
    const { store } = makeTestStore();
    expect(selectCheckoutReady(store.getState(), NOW)).toBe(false);

    const card = makeCardSummary({ expiresAt: NOW + 1 });
    store.dispatch(checkoutActions.detailsSubmitted({ delivery, card, acceptance, remember: false }));
    expect(selectCheckoutReady(store.getState(), NOW)).toBe(true);
    expect(selectCheckoutReady(store.getState(), NOW + 1)).toBe(false);
  });

  it('selectCheckoutReady is false with an expired card', () => {
    const { store } = makeTestStore();
    const expired = makeCardSummary({ expiresAt: NOW - 1 });

    store.dispatch(
      checkoutActions.detailsSubmitted({ delivery, card: expired, acceptance, remember: false }),
    );

    expect(selectCheckoutReady(store.getState(), NOW)).toBe(false);
  });

  it('selectCheckoutReady is false without delivery or acceptance', () => {
    const withoutDelivery = makeTestStore().store;
    withoutDelivery.dispatch(
      checkoutActions.detailsSubmitted({
        delivery,
        card: makeCardSummary({ expiresAt: NOW + 1 }),
        acceptance,
        remember: false,
      }),
    );
    withoutDelivery.dispatch(checkoutActions.deliveryForgotten());
    expect(selectCheckoutReady(withoutDelivery.getState(), NOW)).toBe(false);

    const withoutCard = makeTestStore().store;
    withoutCard.dispatch(
      checkoutActions.detailsSubmitted({
        delivery,
        card: makeCardSummary({ expiresAt: NOW + 1 }),
        acceptance,
        remember: false,
      }),
    );
    withoutCard.dispatch(checkoutActions.cardDiscarded());
    expect(selectCheckoutReady(withoutCard.getState(), NOW)).toBe(false);
  });
});

describe('an attempt in flight', () => {
  const attemptFor = (productId: string, quantity: number) => ({
    key: 'key-1',
    fingerprint: 'abc',
    request: {
      items: [{ productId, quantity }],
      expectedTotalInCents: 20_090_000,
      customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
      shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
      payment: { cardToken: 'tok', installments: 1, acceptanceToken: 'a', personalAuthToken: 'p' },
    },
    source: { type: 'cart' as const },
    card: { brand: 'VISA' as const, last4: '4242' },
    createdAt: NOW,
  });

  it('draws the summary from attempt.request while the attempt is in flight', async () => {
    const { store } = makeTestStore();
    await loadCatalog(store);
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    expect(selectInFlightAttempt(store.getState())).toBeNull();

    store.dispatch(checkoutActions.attemptStarted(attemptFor(GEISHA, 2)));
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));

    expect(selectInFlightAttempt(store.getState())).toMatchObject({ key: 'key-1', inFlight: true });
    expect(selectCheckoutLines(store.getState())).toEqual([{ productId: GEISHA, quantity: 2 }]);
    expect(selectPricedCheckout(store.getState())).toMatchObject([
      { productId: GEISHA, quantity: 2, lineTotalInCents: 19_200_000 },
    ]);
  });

  it('goes back to the cart once the attempt was answered or discarded', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    store.dispatch(checkoutActions.attemptStarted(attemptFor(GEISHA, 2)));

    store.dispatch(checkoutActions.attemptAnswered());
    expect(selectInFlightAttempt(store.getState())).toBeNull();
    expect(selectCheckoutLines(store.getState())).toEqual([{ productId: PINK, quantity: 1 }]);

    store.dispatch(checkoutActions.attemptDiscarded());
    expect(selectCheckoutLines(store.getState())).toEqual([{ productId: PINK, quantity: 1 }]);
  });
});

describe('payment selectors', () => {
  it('knows when a payment is being sent or is current', () => {
    const { store } = makeTestStore();
    expect(selectHasPendingPayment(store.getState())).toBe(false);
    expect(selectCurrentPayment(store.getState())).toBeNull();

    store.dispatch(paymentRequested());
    expect(selectHasPendingPayment(store.getState())).toBe(true);

    const current = makeCurrentPayment();
    store.dispatch(paymentStarted(current));
    expect(selectHasPendingPayment(store.getState())).toBe(true);
    expect(selectCurrentPayment(store.getState())).toEqual(current);
  });
});

describe('order slice', () => {
  it('keeps the order query until it is cleared', () => {
    const { store } = makeTestStore();
    expect(store.getState().order.query).toBeNull();

    store.dispatch(orderActions.queryChanged({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }));
    expect(store.getState().order.query).toEqual({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' });

    store.dispatch(orderActions.queryCleared());
    expect(store.getState().order.query).toBeNull();
  });
});
