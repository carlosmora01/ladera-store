import { describe, expect, it } from '@jest/globals';

import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { ConnectionError } from '../../src/ports/port.errors';
import { api } from '../../src/store/api';
import { paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { payOrder } from '../../src/store/pay-order.thunk';
import { makeActionRecorder } from '../support/action-recorder';
import { ACCEPTANCE, DELIVERY, PINK, prepareCheckout, usableCard } from '../support/checkout-flow';
import { makeStubPorts } from '../support/stub-ports';
import { makeTestStore, type TestStore } from '../support/test-store';
import { makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';
import { waitUntil } from '../support/wait-until';

const SIDRA = 'sidra-antioquia';

const catalogWith = (stock: Record<string, number>) =>
  FAKE_CATALOG.map((product) => ({ ...product, stock: stock[product.id] ?? product.stock }));

const reloadCatalog = (store: TestStore) =>
  store.dispatch(api.endpoints.listProducts.initiate(undefined, { forceRefetch: true }));

const settledAction = (status: 'APPROVED' | 'DECLINED', overrides: { id?: string } = {}) => {
  const current = makeCurrentPayment();
  return paymentSettled({
    transaction: makeTransaction({ status, ...overrides }),
    settledAt: 9_000,
    source: current.source,
    items: current.items,
  });
};

describe('a payment settles exactly once', () => {
  it('a duplicate settled action changes nothing', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));
    store.dispatch(paymentStarted(makeCurrentPayment()));
    store.dispatch(settledAction('APPROVED'));
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );
    const afterFirst = store.getState();

    store.dispatch(settledAction('APPROVED'));

    expect(store.getState()).toEqual(afterFirst);
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    expect(store.getState().checkout.card).toEqual(usableCard());
    expect(store.getState().payment.lastSettled).toMatchObject({ status: 'APPROVED' });
  });

  it('a settled action of another payment changes nothing', () => {
    const { store } = makeTestStore();
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));
    store.dispatch(paymentStarted(makeCurrentPayment()));
    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );
    const before = store.getState();

    store.dispatch(settledAction('APPROVED', { id: 'another-payment' }));

    expect(store.getState()).toEqual(before);
  });

  it('a settled action that is not final changes nothing', () => {
    const { store } = makeTestStore();
    store.dispatch(paymentStarted(makeCurrentPayment()));
    const before = store.getState();
    const current = makeCurrentPayment();

    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ status: 'PENDING' }),
        settledAt: 9_000,
        source: current.source,
        items: current.items,
      }),
    );

    expect(store.getState()).toEqual(before);
  });

  it('the watcher settles a payment once and a late answer does not settle it again', async () => {
    const recorder = makeActionRecorder();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(makeTransaction({ status: 'APPROVED' }));
    const { store } = makeTestStore({ stub, extraMiddleware: [recorder.middleware] });
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 3, stock: 24 }));

    store.dispatch(paymentStarted(makeCurrentPayment()));
    await waitUntil(() => store.getState().payment.lastSettled !== null);
    store.dispatch(settledAction('APPROVED'));

    expect(recorder.count('payment/settled')).toBe(2);
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
  });
});

describe('the catalog does not touch what is being paid', () => {
  async function payForTheLastBags(options: { fail?: boolean } = {}) {
    const stub = makeStubPorts();
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 2 }));
    if (options.fail) stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));
    const made = makeTestStore({ stub });
    await prepareCheckout(made.store);
    await made.store.dispatch(payOrder());
    return made;
  }

  it('a reload while paying for the last bags keeps the cart and the notice empty', async () => {
    const { store, stub } = await payForTheLastBags();
    expect(store.getState().payment.current).not.toBeNull();
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));

    await reloadCatalog(store);

    expect(store.getState().cart).toEqual({ lines: [{ productId: PINK, quantity: 2 }], notice: null });
  });

  it('an attempt without an answer is protected too', async () => {
    const { store, stub } = await payForTheLastBags({ fail: true });
    expect(store.getState().payment.current).toBeNull();
    expect(store.getState().checkout.attempt).toMatchObject({ inFlight: true });
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));

    await reloadCatalog(store);

    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
  });

  it('a direct purchase that is being paid keeps its source', async () => {
    const stub = makeStubPorts();
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 2 }));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 2 }));
    await store.dispatch(payOrder());
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));

    await reloadCatalog(store);

    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: PINK, quantity: 2 });
  });

  it('keeps adjusting the other coffees of the cart while one is being paid', async () => {
    const { store, stub } = await payForTheLastBags();
    store.dispatch(cartActions.itemAdded({ productId: SIDRA, quantity: 3, stock: 12 }));
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0, [SIDRA]: 1 }));

    await reloadCatalog(store);

    expect(store.getState().cart.lines).toEqual([
      { productId: PINK, quantity: 2 },
      { productId: SIDRA, quantity: 1 },
    ]);
    expect(store.getState().cart.notice).toBe('Ajustamos tu pedido: de Sidra solo queda 1 bolsa.');
  });

  it('keeps the cart for a retry when the payment is declined and the stock comes back', async () => {
    const { store, stub } = await payForTheLastBags();
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));
    await reloadCatalog(store);
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 2 }));
    stub.storeApi.getTransaction.mockResolvedValue(makeTransaction({ status: 'DECLINED' }));

    await waitUntil(() => store.getState().payment.lastSettled !== null);
    await waitUntil(() => store.getState().payment.current === null && !store.getState().checkout.attempt);

    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(store.getState().cart.notice).toBeNull();
  });

  it('an attempt that was already answered no longer protects its coffees', async () => {
    const stub = makeStubPorts();
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 2 }));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    store.dispatch(
      checkoutActions.attemptStarted({
        key: 'key-1',
        fingerprint: 'abc',
        request: {
          items: [{ productId: PINK, quantity: 2 }],
          expectedTotalInCents: 17_374_000,
          customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
          shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
          payment: { cardToken: 't', installments: 1, acceptanceToken: 'a', personalAuthToken: 'p' },
        },
        source: { type: 'cart' },
        card: { brand: 'VISA', last4: '4242' },
        createdAt: 1_000_000,
      }),
    );
    store.dispatch(checkoutActions.attemptAnswered());
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));

    await reloadCatalog(store);

    expect(store.getState().cart.lines).toEqual([]);
  });

  it('adjusts again once nothing is being paid', async () => {
    const { store, stub } = await payForTheLastBags();
    stub.storeApi.getTransaction.mockResolvedValue(makeTransaction({ status: 'DECLINED' }));
    await waitUntil(() => store.getState().payment.lastSettled !== null);
    stub.storeApi.listProducts.mockResolvedValue(catalogWith({ [PINK]: 0 }));

    await reloadCatalog(store);

    expect(store.getState().cart).toEqual({
      lines: [],
      notice: 'Ajustamos tu pedido: Pink Bourbon se agotó.',
    });
  });
});
