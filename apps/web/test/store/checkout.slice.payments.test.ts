import { describe, expect, it } from '@jest/globals';

import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { api } from '../../src/store/api';
import { paymentSettled } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import {
  GEISHA,
  PINK,
  acceptance,
  attemptStart,
  card,
  delivery,
  settle,
  submit,
} from '../support/checkout-slice-flow';
import { makeTestStore } from '../support/test-store';
import { makeTransaction } from '../support/transaction-fixtures';

describe('checkout slice and settled payments', () => {
  it('a settled payment clears card, acceptance and attempt', () => {
    for (const status of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
      const { store } = makeTestStore();
      submit(store);
      store.dispatch(checkoutActions.attemptStarted(attemptStart));

      settle(store, status);

      expect(store.getState().checkout).toMatchObject({ card: null, acceptance: null, attempt: null });
    }
  });

  it('APPROVED forgets the delivery unless remembered', () => {
    const forgotten = makeTestStore().store;
    forgotten.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 1 }));
    submit(forgotten, false);
    settle(forgotten, 'APPROVED');
    expect(forgotten.getState().checkout).toMatchObject({ delivery: null, source: { type: 'cart' } });

    const remembered = makeTestStore().store;
    submit(remembered, true);
    settle(remembered, 'APPROVED');
    expect(remembered.getState().checkout).toMatchObject({ delivery, rememberDelivery: true });
  });

  it('DECLINED keeps delivery and source for a retry', () => {
    for (const status of ['DECLINED', 'ERROR', 'VOIDED'] as const) {
      const { store } = makeTestStore();
      store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 2 }));
      submit(store);

      settle(store, status);

      expect(store.getState().checkout).toMatchObject({
        delivery,
        source: { type: 'direct', productId: PINK, quantity: 2 },
      });
    }
  });

  it('ignores a payment that is still pending', () => {
    const { store } = makeTestStore();
    submit(store);

    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ status: 'PENDING' }),
        settledAt: 5_000,
        source: { type: 'cart' },
        items: [],
      }),
    );

    expect(store.getState().checkout).toMatchObject({ card, acceptance, delivery });
  });
});

describe('checkout slice and a direct purchase', () => {
  it('a sold-out direct purchase falls back to the cart source', async () => {
    const { store, stub } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: GEISHA, quantity: 2 }));
    stub.storeApi.listProducts.mockResolvedValue(
      FAKE_CATALOG.map((product) => (product.id === GEISHA ? { ...product, stock: 0 } : product)),
    );

    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
  });

  it('lowers a direct purchase to what is left and leaves it alone when it fits', async () => {
    const { store, stub } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: GEISHA, quantity: 5 }));

    await store.dispatch(api.endpoints.listProducts.initiate());
    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: GEISHA, quantity: 3 });

    stub.storeApi.listProducts.mockResolvedValue([...FAKE_CATALOG]);
    await store.dispatch(api.endpoints.listProducts.initiate(undefined, { forceRefetch: true }));
    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: GEISHA, quantity: 3 });
  });

  it('falls back to the cart when the coffee is no longer in the catalog', async () => {
    const { store, stub } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: GEISHA, quantity: 1 }));
    stub.storeApi.listProducts.mockResolvedValue(FAKE_CATALOG.filter((product) => product.id !== GEISHA));

    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
  });

  it('follows the shortages of the API for a direct purchase', () => {
    const { store } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 4 }));

    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: GEISHA, available: 0 }],
        products: [...FAKE_CATALOG],
      }),
    );
    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: PINK, quantity: 4 });

    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: PINK, available: 2 }],
        products: [...FAKE_CATALOG],
      }),
    );
    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: PINK, quantity: 2 });

    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: PINK, available: 0 }],
        products: [...FAKE_CATALOG],
      }),
    );
    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
  });

  it('leaves a cart source alone when the catalog arrives', async () => {
    const { store } = makeTestStore();

    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
  });
});

describe('checkout slice and the payment attempt', () => {
  it('attemptStarted records the attempt in flight and attemptAnswered clears inFlight', () => {
    const { store } = makeTestStore();

    store.dispatch(checkoutActions.attemptStarted(attemptStart));
    expect(store.getState().checkout.attempt).toEqual({ ...attemptStart, inFlight: true });

    store.dispatch(checkoutActions.attemptAnswered());
    expect(store.getState().checkout.attempt).toEqual({ ...attemptStart, inFlight: false });
  });

  it('attemptAnswered without an attempt does nothing and attemptDiscarded removes it', () => {
    const { store } = makeTestStore();
    store.dispatch(checkoutActions.attemptAnswered());
    expect(store.getState().checkout.attempt).toBeNull();

    store.dispatch(checkoutActions.attemptStarted(attemptStart));
    store.dispatch(checkoutActions.attemptDiscarded());
    expect(store.getState().checkout.attempt).toBeNull();
  });

  it('an in-flight attempt survives cart changes and new details', async () => {
    const { store, stub } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: GEISHA, quantity: 2 }));
    store.dispatch(checkoutActions.attemptStarted(attemptStart));
    const attempt = store.getState().checkout.attempt;

    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    store.dispatch(cartActions.itemRemoved(PINK));
    store.dispatch(cartActions.quantityChanged({ productId: PINK, quantity: 3, stock: 24 }));
    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: GEISHA, available: 0 }],
        products: [...FAKE_CATALOG],
      }),
    );
    submit(store);
    submit(store, true);
    store.dispatch(checkoutActions.cardDiscarded());
    store.dispatch(checkoutActions.deliveryForgotten());
    store.dispatch(checkoutActions.started({ type: 'cart' }));
    store.dispatch(checkoutActions.closed());
    stub.storeApi.listProducts.mockResolvedValue(FAKE_CATALOG.map((product) => ({ ...product, stock: 0 })));
    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().checkout.attempt).toEqual(attempt);
    expect(store.getState().checkout.attempt?.inFlight).toBe(true);
  });
});
