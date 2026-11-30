import { describe, expect, it } from '@jest/globals';

import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { api } from '../../src/store/api';
import { cartActions } from '../../src/store/cart.slice';
import { makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';
import { makeTestStore } from '../support/test-store';

const PINK = 'pink-bourbon-huila';
const GEISHA = 'geisha-narino';
const SIDRA = 'sidra-antioquia';

describe('cart slice', () => {
  it('starts empty and without a notice', () => {
    expect(makeTestStore().store.getState().cart).toEqual({ lines: [], notice: null });
  });

  it('caps Geisha at its stock of 3 and any coffee at 5', () => {
    const { store } = makeTestStore();

    store.dispatch(cartActions.itemAdded({ productId: GEISHA, quantity: 5, stock: 3 }));
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 9, stock: 24 }));
    expect(store.getState().cart.lines).toEqual([
      { productId: GEISHA, quantity: 3 },
      { productId: PINK, quantity: 5 },
    ]);

    store.dispatch(cartActions.quantityChanged({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(cartActions.quantityChanged({ productId: GEISHA, quantity: 99, stock: 3 }));
    expect(store.getState().cart.lines).toEqual([
      { productId: GEISHA, quantity: 3 },
      { productId: PINK, quantity: 2 },
    ]);
  });

  it('does not add sold-out coffees and removes a line', () => {
    const { store } = makeTestStore();

    store.dispatch(cartActions.itemAdded({ productId: 'caturra-natural-cauca', quantity: 1, stock: 0 }));
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);

    store.dispatch(cartActions.itemRemoved(PINK));
    expect(store.getState().cart.lines).toEqual([]);
  });

  it('reconciles with a new catalog and explains', async () => {
    const { store, stub } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: GEISHA, quantity: 3, stock: 3 }));
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    stub.storeApi.listProducts.mockResolvedValue(
      FAKE_CATALOG.map((product) => (product.id === GEISHA ? { ...product, stock: 1 } : product)),
    );

    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().cart.lines).toEqual([
      { productId: GEISHA, quantity: 1 },
      { productId: PINK, quantity: 2 },
    ]);
    expect(store.getState().cart.notice).toBe('Ajustamos tu pedido: de Geisha solo queda 1 bolsa.');

    store.dispatch(cartActions.noticeDismissed());
    expect(store.getState().cart.notice).toBeNull();
  });

  it('keeps the notice and the lines when the catalog already fits', async () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: PINK, available: 1 }],
        products: [...FAKE_CATALOG],
      }),
    );
    const notice = store.getState().cart.notice;
    expect(notice).toBe('Ajustamos tu pedido: de Pink Bourbon solo queda 1 bolsa.');

    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(store.getState().cart).toEqual({ lines: [{ productId: PINK, quantity: 1 }], notice });
  });

  it('lowers the cart to the shortages the API reported', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: GEISHA, quantity: 3, stock: 3 }));
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));

    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [
          { productId: GEISHA, available: 1 },
          { productId: PINK, available: 0 },
        ],
        products: [...FAKE_CATALOG],
      }),
    );

    expect(store.getState().cart).toEqual({
      lines: [{ productId: GEISHA, quantity: 1 }],
      notice: 'Ajustamos tu pedido: de Geisha solo queda 1 bolsa. Pink Bourbon se agotó.',
    });
  });

  it('an approved cart payment subtracts what was bought and keeps later additions', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));
    store.dispatch(cartActions.itemAdded({ productId: SIDRA, quantity: 1, stock: 12 }));
    const current = makeCurrentPayment({ items: [{ productId: PINK, quantity: 2 }] });
    store.dispatch(paymentStarted(current));

    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ status: 'APPROVED' }),
        settledAt: 5_000,
        source: current.source,
        items: current.items,
      }),
    );

    expect(store.getState().cart.lines).toEqual([
      { productId: PINK, quantity: 1 },
      { productId: SIDRA, quantity: 1 },
    ]);
  });

  it('a declined payment and a direct purchase leave the cart alone', () => {
    const direct = { type: 'direct' as const, productId: PINK, quantity: 2 };
    const cases = [
      { status: 'DECLINED', source: { type: 'cart' as const } },
      { status: 'ERROR', source: { type: 'cart' as const } },
      { status: 'VOIDED', source: { type: 'cart' as const } },
      { status: 'APPROVED', source: direct },
    ] as const;

    for (const { status, source } of cases) {
      const { store } = makeTestStore();
      store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
      const before = store.getState().cart;
      const current = makeCurrentPayment({ source });
      store.dispatch(paymentStarted(current));

      store.dispatch(
        paymentSettled({
          transaction: makeTransaction({ status }),
          settledAt: 5_000,
          source: current.source,
          items: current.items,
        }),
      );

      expect(store.getState().cart).toEqual(before);
    }
  });
});
