import { describe, expect, it } from '@jest/globals';

import {
  paymentFailed,
  paymentForgotten,
  paymentRequested,
  paymentSettled,
  paymentStarted,
} from '../../src/store/app.actions';
import { checkoutActions } from '../../src/store/checkout.slice';
import { paymentActions } from '../../src/store/payment.slice';
import { makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';
import { makeTestStore, type TestStore } from '../support/test-store';

const settle = (
  store: TestStore,
  status: 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED',
  settledAt = 9_000,
) => {
  const current = makeCurrentPayment();
  store.dispatch(
    paymentSettled({
      transaction: makeTransaction({ status }),
      settledAt,
      source: current.source,
      items: current.items,
    }),
  );
};

describe('payment slice', () => {
  it('starts idle', () => {
    expect(makeTestStore().store.getState().payment).toEqual({
      paying: false,
      current: null,
      lastSettled: null,
      lastPurchase: null,
      lastFailureRequestId: null,
    });
  });

  it('requested then started sets current and stops paying', () => {
    const { store } = makeTestStore();
    const current = makeCurrentPayment();

    store.dispatch(paymentRequested());
    expect(store.getState().payment).toMatchObject({ paying: true, current: null });

    store.dispatch(paymentStarted(current));
    expect(store.getState().payment).toMatchObject({ paying: false, current });
  });

  it('failed keeps the requestId it was given until the next request', () => {
    const { store } = makeTestStore();

    store.dispatch(paymentFailed('req-9'));
    expect(store.getState().payment.lastFailureRequestId).toBe('req-9');

    store.dispatch(paymentRequested());
    expect(store.getState().payment.lastFailureRequestId).toBeNull();
  });

  it('failed stops paying and forgotten drops the current payment', () => {
    const { store } = makeTestStore();
    store.dispatch(paymentRequested());
    store.dispatch(paymentFailed());
    expect(store.getState().payment.paying).toBe(false);

    store.dispatch(paymentStarted(makeCurrentPayment()));
    store.dispatch(paymentForgotten());
    expect(store.getState().payment.current).toBeNull();
    expect(store.getState().payment.lastSettled).toBeNull();
  });

  it('settled moves current to lastSettled with toastPending', () => {
    const { store } = makeTestStore();
    const current = makeCurrentPayment();
    store.dispatch(paymentStarted(current));

    settle(store, 'DECLINED', 9_000);

    expect(store.getState().payment).toEqual({
      paying: false,
      current: null,
      lastSettled: { ...current, status: 'DECLINED', settledAt: 9_000, toastPending: true },
      lastPurchase: null,
      lastFailureRequestId: null,
    });
  });

  it('APPROVED records lastPurchase with items and source', () => {
    const { store } = makeTestStore();
    const current = makeCurrentPayment({
      source: { type: 'direct', productId: 'pink-bourbon-huila', quantity: 2 },
      items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
    });
    store.dispatch(paymentStarted(current));

    settle(store, 'APPROVED');

    expect(store.getState().payment.lastSettled).toMatchObject({ status: 'APPROVED', toastPending: true });
    expect(store.getState().payment.lastPurchase).toEqual({
      transactionId: current.transactionId,
      reference: current.reference,
      email: current.email,
      items: current.items,
      source: current.source,
    });
  });

  it('checkout/started clears lastPurchase', () => {
    const { store } = makeTestStore();
    store.dispatch(paymentStarted(makeCurrentPayment()));
    settle(store, 'APPROVED');
    expect(store.getState().payment.lastPurchase).not.toBeNull();

    store.dispatch(checkoutActions.started({ type: 'cart' }));

    expect(store.getState().payment.lastPurchase).toBeNull();
    expect(store.getState().payment.lastSettled).not.toBeNull();
  });

  it('dismissals clear the purchase and the toast', () => {
    const { store } = makeTestStore();
    store.dispatch(paymentStarted(makeCurrentPayment()));
    settle(store, 'APPROVED');

    store.dispatch(paymentActions.settledToastDismissed());
    expect(store.getState().payment.lastSettled).toMatchObject({ toastPending: false, status: 'APPROVED' });

    store.dispatch(paymentActions.lastPurchaseDismissed());
    expect(store.getState().payment.lastPurchase).toBeNull();
  });

  it('dismissing with nothing settled does nothing', () => {
    const { store } = makeTestStore();

    store.dispatch(paymentActions.settledToastDismissed());
    store.dispatch(paymentActions.lastPurchaseDismissed());

    expect(store.getState().payment.lastSettled).toBeNull();
  });

  it('ignores a settlement of another payment, of a pending one or without a current payment', () => {
    const { store } = makeTestStore();
    const current = makeCurrentPayment();

    settle(store, 'APPROVED');
    expect(store.getState().payment.lastSettled).toBeNull();

    store.dispatch(paymentStarted(current));
    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ id: 'another-id', status: 'APPROVED' }),
        settledAt: 9_000,
        source: current.source,
        items: current.items,
      }),
    );
    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ status: 'PENDING' }),
        settledAt: 9_000,
        source: current.source,
        items: current.items,
      }),
    );

    expect(store.getState().payment.current).toEqual(current);
    expect(store.getState().payment.lastSettled).toBeNull();
  });
});
