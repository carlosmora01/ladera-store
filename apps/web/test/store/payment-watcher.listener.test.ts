import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { ConnectionError, StoreApiError } from '../../src/ports/port.errors';
import { api } from '../../src/store/api';
import { appStarted, paymentForgotten, paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { makeActionRecorder } from '../support/action-recorder';
import { prepareCheckout } from '../support/checkout-flow';
import { makeStubPorts } from '../support/stub-ports';
import { makeTestStore, TEST_NOW } from '../support/test-store';
import { makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';
import { waitUntil } from '../support/wait-until';
import { payOrder } from '../../src/store/pay-order.thunk';

const pending = makeTransaction({ status: 'PENDING' });
const approved = makeTransaction({ status: 'APPROVED' });
const current = makeCurrentPayment({ startedAt: TEST_NOW });

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

afterEach(() => {
  jest.useRealTimers();
});

describe('payment watcher: settling', () => {
  it('settles once when the transaction leaves PENDING', async () => {
    const recorder = makeActionRecorder();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(pending)
      .mockResolvedValue(approved);
    const { store } = makeTestStore({ stub, extraMiddleware: [recorder.middleware] });

    store.dispatch(paymentStarted(current));
    await waitUntil(() => store.getState().payment.lastSettled !== null);
    await sleep(40);

    expect(recorder.count('payment/settled')).toBe(1);
    expect(stub.storeApi.getTransaction).toHaveBeenCalledTimes(3);
    expect(stub.storeApi.getTransaction).toHaveBeenCalledWith(current.transactionId, expect.any(AbortSignal));
    expect(store.getState().payment).toMatchObject({
      current: null,
      lastSettled: { status: 'APPROVED', settledAt: TEST_NOW, toastPending: true },
      lastPurchase: { transactionId: current.transactionId, items: current.items, source: current.source },
    });
  });

  it('carries the source and the items of the payment in the settled action', async () => {
    const recorder = makeActionRecorder();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(makeTransaction({ status: 'DECLINED' }));
    const { store } = makeTestStore({ stub, extraMiddleware: [recorder.middleware] });
    const direct = makeCurrentPayment({
      startedAt: TEST_NOW,
      source: { type: 'direct', productId: 'geisha-narino', quantity: 1 },
      items: [{ productId: 'geisha-narino', quantity: 1 }],
    });

    store.dispatch(paymentStarted(direct));
    await waitUntil(() => store.getState().payment.lastSettled !== null);

    const [settled] = recorder.actions.filter((action) => action.type === paymentSettled.type);
    expect(settled).toMatchObject({
      payload: {
        transaction: { status: 'DECLINED' },
        settledAt: TEST_NOW,
        source: direct.source,
        items: direct.items,
      },
    });
    expect(store.getState().payment.lastPurchase).toBeNull();
  });

  it('a transaction already final at creation settles immediately', async () => {
    const stub = makeStubPorts();
    stub.storeApi.placeOrder.mockResolvedValue({ transaction: approved, replayed: false });
    stub.storeApi.getTransaction.mockResolvedValue(approved);
    const { store } = makeTestStore({
      stub,
      timing: { normalMs: 60_000, slowMs: 60_000, slowAfterMs: 60_000 },
    });
    await prepareCheckout(store);

    await store.dispatch(payOrder());
    await waitUntil(() => store.getState().payment.lastSettled !== null);

    expect(stub.storeApi.getTransaction).toHaveBeenCalledTimes(1);
    expect(store.getState().payment.current).toBeNull();
    expect(store.getState().cart.lines).toEqual([]);
  });

  it('settling refetches the catalog and the quotes', async () => {
    const stub = makeStubPorts();
    stub.storeApi.placeOrder.mockResolvedValue({ transaction: pending, replayed: false });
    stub.storeApi.getTransaction.mockResolvedValueOnce(pending).mockResolvedValue(approved);
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    await store.dispatch(payOrder());
    const loads = stub.storeApi.listProducts.mock.calls.length;
    const quotes = stub.storeApi.quoteOrder.mock.calls.length;

    await waitUntil(() => store.getState().payment.lastSettled !== null);

    await waitUntil(() => stub.storeApi.listProducts.mock.calls.length > loads);
    await waitUntil(() => stub.storeApi.quoteOrder.mock.calls.length > quotes);
  });

  it('settling reads the contracts again for the next payment', async () => {
    const stub = makeStubPorts();
    stub.storeApi.placeOrder.mockResolvedValue({ transaction: pending, replayed: false });
    stub.storeApi.getTransaction.mockResolvedValueOnce(pending).mockResolvedValue(approved);
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    await store.dispatch(api.endpoints.getLegalTerms.initiate());
    await store.dispatch(payOrder());
    const reads = stub.paymentGateway.getLegalTerms.mock.calls.length;

    await waitUntil(() => store.getState().payment.lastSettled !== null);

    await waitUntil(() => stub.paymentGateway.getLegalTerms.mock.calls.length > reads);
  });

  it('a store rebuilt from storage with a current payment settles it without the UI', async () => {
    const first = makeTestStore();
    first.store.dispatch(paymentStarted(current));
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(approved);

    const rebuilt = makeTestStore({ stub, storage: first.storage });
    expect(rebuilt.store.getState().payment.current).toEqual(current);
    await waitUntil(() => rebuilt.store.getState().payment.lastSettled !== null);

    expect(rebuilt.store.getState().payment).toMatchObject({
      current: null,
      lastSettled: { status: 'APPROVED' },
      lastPurchase: { reference: current.reference },
    });
  });

  it('settles once even if the watcher is asked to start twice', async () => {
    const recorder = makeActionRecorder();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValueOnce(pending).mockResolvedValue(approved);
    const { store } = makeTestStore({ stub, extraMiddleware: [recorder.middleware] });

    store.dispatch(paymentStarted(current));
    store.dispatch(appStarted());
    store.dispatch(appStarted());
    await waitUntil(() => store.getState().payment.lastSettled !== null);
    await sleep(40);

    expect(recorder.count('payment/settled')).toBe(1);
  });

  it('does nothing without a current payment', async () => {
    const { store, stub } = makeTestStore();

    store.dispatch(appStarted());
    await sleep(20);

    expect(stub.storeApi.getTransaction).not.toHaveBeenCalled();
    expect(store.getState().payment.current).toBeNull();
  });
});

describe('payment watcher: failures', () => {
  it('TRANSACTION_NOT_FOUND forgets the payment', async () => {
    const recorder = makeActionRecorder();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockRejectedValue(new StoreApiError('TRANSACTION_NOT_FOUND', 404));
    const { store } = makeTestStore({ stub, extraMiddleware: [recorder.middleware] });

    store.dispatch(paymentStarted(current));
    await waitUntil(() => store.getState().payment.current === null);
    await sleep(40);

    expect(recorder.count('payment/forgotten')).toBe(1);
    expect(stub.storeApi.getTransaction).toHaveBeenCalledTimes(1);
    expect(store.getState().payment.lastSettled).toBeNull();
  });

  it('a network error keeps polling', async () => {
    const stub = makeStubPorts();
    stub.storeApi.getTransaction
      .mockRejectedValueOnce(new ConnectionError('network'))
      .mockRejectedValueOnce(new StoreApiError('UNKNOWN', 500))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(approved);
    const { store } = makeTestStore({ stub });

    store.dispatch(paymentStarted(current));
    await waitUntil(() => store.getState().payment.lastSettled !== null);

    expect(stub.storeApi.getTransaction).toHaveBeenCalledTimes(4);
    expect(store.getState().payment.current).toBeNull();
  });
});

describe('payment watcher: the pace', () => {
  const timing = { normalMs: 1_000, slowMs: 3_000, slowAfterMs: 15_000 };

  const startAt = (store: ReturnType<typeof makeTestStore>['store']) => {
    store.dispatch(paymentStarted(makeCurrentPayment({ startedAt: Date.now() })));
  };

  it('polls at normalMs until slowAfterMs and at slowMs after', async () => {
    jest.useFakeTimers();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(pending);
    const { store } = makeTestStore({ stub, now: () => Date.now(), timing });
    const polls = () => stub.storeApi.getTransaction.mock.calls.length;

    startAt(store);
    await jest.advanceTimersByTimeAsync(0);
    expect(polls()).toBe(1);

    await jest.advanceTimersByTimeAsync(999);
    expect(polls()).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(2);

    await jest.advanceTimersByTimeAsync(12_999);
    expect(polls()).toBe(14);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(15);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(polls()).toBe(16);

    await jest.advanceTimersByTimeAsync(2_999);
    expect(polls()).toBe(16);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(17);
    await jest.advanceTimersByTimeAsync(3_000);
    expect(polls()).toBe(18);
  });

  it('waits slowMs after a failure and goes back to normalMs after an answer', async () => {
    jest.useFakeTimers();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction
      .mockRejectedValueOnce(new ConnectionError('timeout'))
      .mockResolvedValue(pending);
    const { store } = makeTestStore({ stub, now: () => Date.now(), timing });
    const polls = () => stub.storeApi.getTransaction.mock.calls.length;

    startAt(store);
    await jest.advanceTimersByTimeAsync(0);
    expect(polls()).toBe(1);

    await jest.advanceTimersByTimeAsync(2_999);
    expect(polls()).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(2);

    await jest.advanceTimersByTimeAsync(999);
    expect(polls()).toBe(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(3);
  });

  it('measures the slow threshold from startedAt and not from the moment the watcher starts', async () => {
    jest.useFakeTimers();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(pending);
    const { store } = makeTestStore({ stub, now: () => Date.now(), timing });
    const polls = () => stub.storeApi.getTransaction.mock.calls.length;

    store.dispatch(paymentStarted(makeCurrentPayment({ startedAt: Date.now() - 20_000 })));
    await jest.advanceTimersByTimeAsync(0);
    expect(polls()).toBe(1);

    await jest.advanceTimersByTimeAsync(2_999);
    expect(polls()).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(polls()).toBe(2);
  });

  it('stops polling when the payment is gone', async () => {
    jest.useFakeTimers();
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(pending);
    const { store } = makeTestStore({ stub, now: () => Date.now(), timing });

    startAt(store);
    await jest.advanceTimersByTimeAsync(0);
    store.dispatch(paymentForgotten());
    await jest.advanceTimersByTimeAsync(10_000);

    expect(stub.storeApi.getTransaction).toHaveBeenCalledTimes(1);
  });

  it('reads the transaction through the same cache the status screen uses', async () => {
    const stub = makeStubPorts();
    stub.storeApi.getTransaction.mockResolvedValue(approved);
    const { store } = makeTestStore({ stub });

    store.dispatch(paymentStarted(current));
    await waitUntil(() => store.getState().payment.lastSettled !== null);

    expect(api.endpoints.getTransaction.select(current.transactionId)(store.getState()).data).toEqual(
      approved,
    );
  });
});
