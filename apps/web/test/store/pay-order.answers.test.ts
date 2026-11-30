import { describe, expect, it } from '@jest/globals';

import type { Quote } from '../../src/domain/checkout';
import { ConnectionError, StoreApiError } from '../../src/ports/port.errors';
import { api } from '../../src/store/api';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { payOrder } from '../../src/store/pay-order.thunk';
import { makeActionRecorder } from '../support/action-recorder';
import {
  ACCEPTANCE,
  DELIVERY,
  PINK,
  PINK_LINES,
  prepareCheckout,
  usableCard,
} from '../support/checkout-flow';
import { STUB_QUOTE } from '../support/stub-ports';
import { makeTestStore, TEST_NOW } from '../support/test-store';
import { makeTransaction } from '../support/transaction-fixtures';
import { waitUntil } from '../support/wait-until';

describe('payOrder: when it does not call the API', () => {
  it('runs once when dispatched twice', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);

    const results = await Promise.all([store.dispatch(payOrder()), store.dispatch(payOrder())]);

    expect(stub.storeApi.placeOrder).toHaveBeenCalledTimes(1);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: { kind: 'incomplete' } });
  });

  it('does not run while a payment is current', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    await store.dispatch(payOrder());

    const again = await store.dispatch(payOrder());

    expect(again).toEqual({ ok: false, error: { kind: 'incomplete' } });
    expect(stub.storeApi.placeOrder).toHaveBeenCalledTimes(1);
  });

  it('card-expired without calling the API', async () => {
    const recorder = makeActionRecorder();
    const { store, stub } = makeTestStore({ extraMiddleware: [recorder.middleware] });
    await prepareCheckout(store, { card: { ...usableCard(), expiresAt: TEST_NOW } });

    const result = await store.dispatch(payOrder());

    expect(result).toEqual({ ok: false, error: { kind: 'card-expired' } });
    expect(stub.storeApi.placeOrder).not.toHaveBeenCalled();
    expect(recorder.count('payment/requested')).toBe(0);
    expect(store.getState().payment.paying).toBe(false);
  });

  it('says card-expired before it says something is missing', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store, { card: { ...usableCard(), expiresAt: TEST_NOW } });
    store.dispatch(checkoutActions.deliveryForgotten());

    expect(await store.dispatch(payOrder())).toEqual({ ok: false, error: { kind: 'card-expired' } });
    expect(stub.storeApi.placeOrder).not.toHaveBeenCalled();
  });

  it('is incomplete without the delivery, the contracts, a quote or lines', async () => {
    const withoutDelivery = makeTestStore();
    await prepareCheckout(withoutDelivery.store);
    withoutDelivery.store.dispatch(checkoutActions.deliveryForgotten());

    const withoutCard = makeTestStore();
    await prepareCheckout(withoutCard.store);
    withoutCard.store.dispatch(checkoutActions.cardDiscarded());

    const withoutQuote = makeTestStore();
    withoutQuote.store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    withoutQuote.store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: DELIVERY,
        card: usableCard(),
        acceptance: ACCEPTANCE,
        remember: false,
      }),
    );

    const withoutLines = makeTestStore();

    for (const { store, stub } of [withoutDelivery, withoutCard, withoutQuote, withoutLines]) {
      expect(await store.dispatch(payOrder())).toEqual({ ok: false, error: { kind: 'incomplete' } });
      expect(stub.storeApi.placeOrder).not.toHaveBeenCalled();
      expect(store.getState().payment.paying).toBe(false);
    }
  });
});

describe('payOrder: answers of the API', () => {
  it('OUT_OF_STOCK adjusts the cart and refetches products', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    const loadsBefore = stub.storeApi.listProducts.mock.calls.length;
    stub.storeApi.placeOrder.mockRejectedValueOnce(
      new StoreApiError('OUT_OF_STOCK', 409, { shortages: [{ productId: PINK, available: 1 }] }),
    );

    const result = await store.dispatch(payOrder());

    const adjustments = 'Ajustamos tu pedido: de Pink Bourbon solo queda 1 bolsa.';
    expect(result).toEqual({ ok: false, error: { kind: 'out-of-stock', adjustments } });
    expect(store.getState().cart).toEqual({ lines: [{ productId: PINK, quantity: 1 }], notice: adjustments });
    expect(store.getState().checkout.attempt).toBeNull();
    await waitUntil(() => stub.storeApi.listProducts.mock.calls.length > loadsBefore);
  });

  it('AMOUNT_MISMATCH replaces the cached quote', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    const newQuote: Quote = { ...STUB_QUOTE, productsInCents: 14_000_000, totalInCents: 15_190_000 };
    stub.storeApi.placeOrder.mockRejectedValueOnce(
      new StoreApiError('AMOUNT_MISMATCH', 409, { quote: newQuote }),
    );

    const result = await store.dispatch(payOrder());

    expect(result).toEqual({ ok: false, error: { kind: 'amount-mismatch', quote: newQuote } });
    expect(api.endpoints.quoteOrder.select(PINK_LINES)(store.getState()).data).toEqual(newQuote);
    expect(store.getState().checkout.attempt).toBeNull();

    await store.dispatch(payOrder());
    const [secondRequest, secondKey] = stub.storeApi.placeOrder.mock.calls[1] ?? [];
    expect(secondRequest?.expectedTotalInCents).toBe(15_190_000);
    expect(secondKey).not.toBe(stub.storeApi.placeOrder.mock.calls[0]?.[1]);
  });

  it('PRODUCT_NOT_FOUND refetches products and says so', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    const loadsBefore = stub.storeApi.listProducts.mock.calls.length;
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('PRODUCT_NOT_FOUND', 404));

    const result = await store.dispatch(payOrder());

    expect(result).toEqual({ ok: false, error: { kind: 'product-not-found' } });
    expect(store.getState().checkout.attempt).toBeNull();
    await waitUntil(() => stub.storeApi.listProducts.mock.calls.length > loadsBefore);
  });

  it('VALIDATION_FAILED without a field is invalid-order with a null field', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('VALIDATION_FAILED', 400));

    expect(await store.dispatch(payOrder())).toEqual({
      ok: false,
      error: { kind: 'invalid-order', field: null },
    });
  });

  it('an answer the SPA cannot use is unexpected and discards the attempt', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('AMOUNT_MISMATCH', 409));
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('IDEMPOTENCY_KEY_REQUIRED', 400));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect(await store.dispatch(payOrder())).toEqual({ ok: false, error: { kind: 'unexpected' } });
      expect(store.getState().checkout.attempt).toBeNull();
    }
  });
});

describe('payOrder: an attempt that did not get an answer', () => {
  it('an in-flight attempt is resent verbatim even if the cart changed and the quote would fail', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));
    await store.dispatch(payOrder());
    const quotesBefore = stub.storeApi.quoteOrder.mock.calls.length;
    stub.storeApi.quoteOrder.mockRejectedValue(
      new StoreApiError('OUT_OF_STOCK', 409, { shortages: [{ productId: PINK, available: 0 }] }),
    );
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    store.dispatch(checkoutActions.deliveryForgotten());
    store.dispatch(checkoutActions.cardDiscarded());

    const result = await store.dispatch(payOrder());

    expect(result).toMatchObject({ ok: true });
    expect(stub.storeApi.quoteOrder.mock.calls).toHaveLength(quotesBefore);
    const [first, second] = stub.storeApi.placeOrder.mock.calls;
    expect(second?.[1]).toBe(first?.[1]);
    expect(second?.[0]).toEqual(first?.[0]);
    expect(store.getState().payment.current).toMatchObject({ items: PINK_LINES, source: { type: 'cart' } });
  });

  it('an unknown error keeps its requestId in the state until the next attempt', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('UNKNOWN', 418, {}, 'req-1'));
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('INVALID_ORDER', 400, {}, 'req-2'));

    await store.dispatch(payOrder());
    expect(store.getState().payment.lastFailureRequestId).toBe('req-1');

    await store.dispatch(payOrder());
    expect(store.getState().payment.lastFailureRequestId).toBeNull();
  });

  it('a connection failure leaves no requestId', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('timeout'));

    await store.dispatch(payOrder());

    expect(store.getState().payment.lastFailureRequestId).toBeNull();
  });

  it('a store rebuilt with an in-flight attempt resends it once on start and sets current', async () => {
    const first = makeTestStore();
    await prepareCheckout(first.store);
    first.stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));
    await first.store.dispatch(payOrder());
    const [sentRequest, sentKey] = first.stub.storeApi.placeOrder.mock.calls[0] ?? [];
    if (!sentRequest || !sentKey) throw new Error('The first payment never reached the API');

    const rebuilt = makeTestStore({ storage: first.storage });
    await waitUntil(() => rebuilt.store.getState().payment.current !== null);

    expect(rebuilt.stub.storeApi.placeOrder).toHaveBeenCalledTimes(1);
    expect(rebuilt.stub.storeApi.placeOrder).toHaveBeenCalledWith(sentRequest, sentKey);
    expect(rebuilt.store.getState().payment).toMatchObject({
      paying: false,
      current: { transactionId: makeTransaction().id, items: PINK_LINES, source: { type: 'cart' } },
    });
    expect(rebuilt.store.getState().checkout.attempt).toMatchObject({ inFlight: false });
  });

  it('a store rebuilt without an in-flight attempt sends nothing on start', async () => {
    const first = makeTestStore();
    await prepareCheckout(first.store);

    const rebuilt = makeTestStore({ storage: first.storage });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 20);
    });

    expect(rebuilt.stub.storeApi.placeOrder).not.toHaveBeenCalled();
    expect(rebuilt.store.getState().payment.current).toBeNull();
  });

  it('keeps the original source of the attempt even if the checkout was closed meanwhile', async () => {
    const first = makeTestStore();
    await prepareCheckout(first.store);
    first.store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 2 }));
    first.stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));
    await first.store.dispatch(payOrder());
    first.store.dispatch(checkoutActions.closed());

    const rebuilt = makeTestStore({ storage: first.storage });
    await waitUntil(() => rebuilt.store.getState().payment.current !== null);

    expect(rebuilt.store.getState().payment.current).toMatchObject({
      source: { type: 'direct', productId: PINK, quantity: 2 },
      card: { brand: 'VISA', last4: '4242' },
    });
  });
});
