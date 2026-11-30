import { describe, expect, it } from '@jest/globals';

import { buildPlaceOrderRequest } from '../../src/domain/checkout';
import { fingerprintOf } from '../../src/domain/fingerprint';
import { ConnectionError, GatewayError, StoreApiError } from '../../src/ports/port.errors';
import { api } from '../../src/store/api';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { payOrder } from '../../src/store/pay-order.thunk';
import { PROGRESS_KEY } from '../../src/store/persistence';
import { CARD_DATA, findCardData, makeActionRecorder, parsedStorage } from '../support/action-recorder';
import {
  ACCEPTANCE,
  DELIVERY,
  PINK,
  PINK_LINES,
  UUID_V4,
  placed,
  prepareCheckout,
  requestKeys,
  usableCard,
} from '../support/checkout-flow';
import { STUB_QUOTE, makeStubPorts } from '../support/stub-ports';
import { makeTestStore, TEST_NOW } from '../support/test-store';
import { makeTransaction } from '../support/transaction-fixtures';

describe('payOrder: what it sends', () => {
  it('sends the quote total as expectedTotalInCents and the card token, never a card number', async () => {
    const recorder = makeActionRecorder();
    const { store, stub, storage } = makeTestStore({ extraMiddleware: [recorder.middleware] });
    await prepareCheckout(store);

    const result = await store.dispatch(payOrder());

    expect(result).toMatchObject({ ok: true, transaction: { reference: 'LAD-7K2Q9DXM4P' } });
    expect(stub.storeApi.placeOrder).toHaveBeenCalledTimes(1);
    const [request, key] = stub.storeApi.placeOrder.mock.calls[0] ?? [];
    expect(request).toEqual({
      items: [{ productId: PINK, quantity: 2 }],
      expectedTotalInCents: STUB_QUOTE.totalInCents,
      customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
      shipping: { address: 'Calle 10 # 5-20', city: 'Medellín', region: 'Antioquia' },
      payment: {
        cardToken: usableCard().token,
        installments: 3,
        acceptanceToken: ACCEPTANCE.acceptanceToken,
        personalAuthToken: ACCEPTANCE.personalAuthToken,
      },
    });
    expect(key).toMatch(UUID_V4);

    const everything = [recorder.actions, store.getState(), parsedStorage(storage.dump())];
    expect(findCardData(everything, CARD_DATA)).toEqual([]);
  });

  it('starts the payment with the masked card, the typed email and the local time', async () => {
    const { store } = makeTestStore();
    await prepareCheckout(store);

    await store.dispatch(payOrder());

    expect(store.getState().payment).toMatchObject({
      paying: false,
      current: {
        transactionId: makeTransaction().id,
        reference: 'LAD-7K2Q9DXM4P',
        email: 'ana@example.com',
        startedAt: TEST_NOW,
        source: { type: 'cart' },
        items: PINK_LINES,
        card: { brand: 'VISA', last4: '4242' },
      },
    });
    expect(store.getState().checkout.attempt).toMatchObject({ inFlight: false });
  });

  it('dispatches payment/requested before calling the API and payment/started after', async () => {
    const recorder = makeActionRecorder();
    const { store, stub } = makeTestStore({ extraMiddleware: [recorder.middleware] });
    await prepareCheckout(store);
    const order = [
      'payment/requested',
      'checkout/attemptStarted',
      'checkout/attemptAnswered',
      'payment/started',
    ];
    const inOrder = () => recorder.types().filter((type) => order.includes(type));
    let seenByTheApi: string[] = [];
    stub.storeApi.placeOrder.mockImplementation(() => {
      seenByTheApi = inOrder();
      return Promise.resolve(placed());
    });

    await store.dispatch(payOrder());

    expect(seenByTheApi).toEqual(order.slice(0, 2));
    expect(inOrder()).toEqual(order);
  });
});

const termsWith = (n: number) => ({
  endUserPolicy: { token: `accept-${n}`, permalink: 'https://example.com/legal/reglamento-de-prueba.pdf' },
  personalDataAuth: { token: `personal-${n}`, permalink: 'https://example.com/legal/datos-de-prueba.pdf' },
});

describe('payOrder: the acceptance tokens', () => {
  it('two consecutive payments never send the same token', async () => {
    const stub = makeStubPorts();
    stub.paymentGateway.getLegalTerms.mockResolvedValueOnce(termsWith(1)).mockResolvedValueOnce(termsWith(2));
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('INVALID_ORDER', 400));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);

    await store.dispatch(payOrder());
    await store.dispatch(payOrder());

    const sent = stub.storeApi.placeOrder.mock.calls.map(([request]) => [
      request.payment.acceptanceToken,
      request.payment.personalAuthToken,
    ]);
    expect(sent).toEqual([
      ['accept-1', 'personal-1'],
      ['accept-2', 'personal-2'],
    ]);
    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledTimes(2);
  });

  it('reads the contracts again even when they are cached', async () => {
    const stub = makeStubPorts();
    stub.paymentGateway.getLegalTerms.mockResolvedValueOnce(termsWith(1)).mockResolvedValueOnce(termsWith(2));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    await store.dispatch(api.endpoints.getLegalTerms.initiate());
    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledTimes(1);

    await store.dispatch(payOrder());

    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledTimes(2);
    expect(stub.storeApi.placeOrder.mock.calls[0]?.[0].payment.acceptanceToken).toBe('accept-2');
  });

  it('does not ask for new tokens when it resends an attempt in flight', async () => {
    const stub = makeStubPorts();
    stub.paymentGateway.getLegalTerms.mockResolvedValue(termsWith(1));
    stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);
    await store.dispatch(payOrder());
    stub.paymentGateway.getLegalTerms.mockResolvedValue(termsWith(2));

    await store.dispatch(payOrder());

    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledTimes(1);
    const [first, second] = stub.storeApi.placeOrder.mock.calls;
    expect(second?.[0]).toEqual(first?.[0]);
    expect(second?.[0].payment.acceptanceToken).toBe('accept-1');
  });

  it('sends nothing when the contracts cannot be read, and lets the person try again', async () => {
    const stub = makeStubPorts();
    stub.paymentGateway.getLegalTerms.mockRejectedValueOnce(new GatewayError('network'));
    const { store } = makeTestStore({ stub });
    await prepareCheckout(store);

    expect(await store.dispatch(payOrder())).toEqual({ ok: false, error: { kind: 'connection' } });

    expect(stub.storeApi.placeOrder).not.toHaveBeenCalled();
    expect(store.getState().payment.paying).toBe(false);
    expect(store.getState().checkout.attempt).toBeNull();
    expect(await store.dispatch(payOrder())).toMatchObject({ ok: true });
  });
});

describe('payOrder: the idempotency key', () => {
  it('stores the attempt before calling the API', async () => {
    const { store, stub, storage } = makeTestStore();
    await prepareCheckout(store);
    const seen: { key: string; progress: unknown }[] = [];
    stub.storeApi.placeOrder.mockImplementation((_request, key) => {
      seen.push({ key, progress: parsedStorage(storage.dump())[PROGRESS_KEY] });
      return Promise.resolve(placed());
    });

    await store.dispatch(payOrder());

    expect(seen).toHaveLength(1);
    expect(seen[0]?.key).toMatch(UUID_V4);
    expect(seen[0]?.progress).toMatchObject({ checkout: { attempt: { key: seen[0]?.key, inFlight: true } } });
  });

  it('reuses the key for an identical body after a network failure', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new ConnectionError('network'));

    const first = await store.dispatch(payOrder());
    expect(first).toEqual({ ok: false, error: { kind: 'connection' } });
    expect(store.getState().payment.paying).toBe(false);
    expect(store.getState().checkout.attempt).toMatchObject({ inFlight: true });

    const second = await store.dispatch(payOrder());

    expect(second).toMatchObject({ ok: true });
    const keys = requestKeys(stub.storeApi.placeOrder.mock.calls);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(stub.storeApi.placeOrder.mock.calls[0]?.[0]).toEqual(stub.storeApi.placeOrder.mock.calls[1]?.[0]);
  });

  it('reuses the key of a settled attempt when the body is identical', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    const quote = STUB_QUOTE;
    const request = buildPlaceOrderRequest({
      lines: PINK_LINES,
      quote,
      delivery: DELIVERY,
      card: usableCard(),
      acceptance: ACCEPTANCE,
    });
    store.dispatch(
      checkoutActions.attemptStarted({
        key: 'old-key',
        fingerprint: fingerprintOf(request),
        request,
        source: { type: 'cart' },
        card: { brand: 'VISA', last4: '4242' },
        createdAt: TEST_NOW,
      }),
    );
    store.dispatch(checkoutActions.attemptAnswered());

    await store.dispatch(payOrder());

    expect(requestKeys(stub.storeApi.placeOrder.mock.calls)).toEqual(['old-key']);
  });

  it('a changed cart gets a new key', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    const request = buildPlaceOrderRequest({
      lines: PINK_LINES,
      quote: STUB_QUOTE,
      delivery: DELIVERY,
      card: usableCard(),
      acceptance: ACCEPTANCE,
    });
    store.dispatch(
      checkoutActions.attemptStarted({
        key: 'old-key',
        fingerprint: fingerprintOf(request),
        request,
        source: { type: 'cart' },
        card: { brand: 'VISA', last4: '4242' },
        createdAt: TEST_NOW,
      }),
    );
    store.dispatch(checkoutActions.attemptAnswered());
    const changed = [{ productId: PINK, quantity: 3 }];
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 1, stock: 24 }));
    await store.dispatch(api.endpoints.quoteOrder.initiate(changed));

    await store.dispatch(payOrder());

    const [key] = requestKeys(stub.storeApi.placeOrder.mock.calls);
    expect(key).toMatch(UUID_V4);
    expect(key).not.toBe('old-key');
    expect(stub.storeApi.placeOrder.mock.calls[0]?.[0].items).toEqual(changed);
  });

  it('an API error answer discards the attempt so the next body gets a new key', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(
      new StoreApiError('INVALID_ORDER', 400, { field: 'shipping.region' }),
    );

    const first = await store.dispatch(payOrder());
    expect(first).toEqual({ ok: false, error: { kind: 'invalid-order', field: 'shipping.region' } });
    expect(store.getState().checkout.attempt).toBeNull();
    expect(store.getState().payment).toMatchObject({ paying: false, current: null });

    await store.dispatch(payOrder());

    const [firstKey, secondKey] = requestKeys(stub.storeApi.placeOrder.mock.calls);
    expect(secondKey).toMatch(UUID_V4);
    expect(secondKey).not.toBe(firstKey);
  });

  it('IDEMPOTENCY_KEY_REUSED discards the attempt', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new StoreApiError('IDEMPOTENCY_KEY_REUSED', 422));

    const result = await store.dispatch(payOrder());

    expect(result).toEqual({ ok: false, error: { kind: 'key-reused' } });
    expect(store.getState().checkout.attempt).toBeNull();
    expect(store.getState().payment.paying).toBe(false);
  });

  it('an UNKNOWN error or a status of 500 or more keeps the attempt in flight with the same key', async () => {
    const failures: unknown[] = [
      new StoreApiError('UNKNOWN', 418, {}, 'req-1'),
      new StoreApiError('UNKNOWN', 500),
      new StoreApiError('OUT_OF_STOCK', 503),
      new ConnectionError('invalid-response'),
      new ConnectionError('timeout'),
    ];
    for (const failure of failures) {
      const { store, stub } = makeTestStore();
      await prepareCheckout(store);
      stub.storeApi.placeOrder.mockRejectedValueOnce(failure);

      const result = await store.dispatch(payOrder());

      expect(result).toEqual({ ok: false, error: { kind: 'connection' } });
      expect(store.getState().checkout.attempt).toMatchObject({ inFlight: true });
      expect(store.getState().cart.lines).toEqual(PINK_LINES);

      await store.dispatch(payOrder());
      const [first, second] = requestKeys(stub.storeApi.placeOrder.mock.calls);
      expect(second).toBe(first);
    }
  });

  it('something that is not from a port is unexpected and also keeps the attempt', async () => {
    const { store, stub } = makeTestStore();
    await prepareCheckout(store);
    stub.storeApi.placeOrder.mockRejectedValueOnce(new Error('boom'));

    const result = await store.dispatch(payOrder());

    expect(result).toEqual({ ok: false, error: { kind: 'unexpected' } });
    expect(store.getState().checkout.attempt).toMatchObject({ inFlight: true });
  });
});
