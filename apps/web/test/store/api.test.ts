import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { ConnectionError, GatewayError, StoreApiError } from '../../src/ports/port.errors';
import { api, toApiError } from '../../src/store/api';
import { appStarted, paymentSettled, paymentStarted } from '../../src/store/app.actions';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { orderActions } from '../../src/store/order.slice';
import { STUB_LEGAL_TERMS, STUB_QUOTE } from '../support/stub-ports';
import { makeCardSummary, makeCurrentPayment, makeTransaction } from '../support/transaction-fixtures';
import { loggedErrors, makeTestStore } from '../support/test-store';

const PINK = 'pink-bourbon-huila';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('endpoints', () => {
  it('listProducts fills the cache from the port', async () => {
    const { store, stub } = makeTestStore();

    const result = await store.dispatch(api.endpoints.listProducts.initiate());
    await store.dispatch(api.endpoints.listProducts.initiate());

    expect(result.data).toEqual(FAKE_CATALOG);
    expect(api.endpoints.listProducts.select()(store.getState()).data).toEqual(FAKE_CATALOG);
    expect(stub.storeApi.listProducts).toHaveBeenCalledTimes(1);
  });

  it('refetches the catalog on demand', async () => {
    const { store, stub } = makeTestStore();
    await store.dispatch(api.endpoints.listProducts.initiate());

    await store.dispatch(api.endpoints.listProducts.initiate(undefined, { forceRefetch: true }));

    expect(stub.storeApi.listProducts).toHaveBeenCalledTimes(2);
  });

  it('quoteOrder is cached by lines', async () => {
    const { store, stub } = makeTestStore();
    const lines = [{ productId: PINK, quantity: 2 }];

    const first = await store.dispatch(api.endpoints.quoteOrder.initiate(lines));
    await store.dispatch(api.endpoints.quoteOrder.initiate([{ productId: PINK, quantity: 2 }]));
    expect(first.data).toEqual(STUB_QUOTE);
    expect(stub.storeApi.quoteOrder).toHaveBeenCalledTimes(1);
    expect(stub.storeApi.quoteOrder).toHaveBeenCalledWith(lines, expect.any(AbortSignal));

    await store.dispatch(api.endpoints.quoteOrder.initiate([{ productId: PINK, quantity: 3 }]));
    expect(stub.storeApi.quoteOrder).toHaveBeenCalledTimes(2);
  });

  it('getLegalTerms asks the gateway', async () => {
    const { store, stub } = makeTestStore();

    const result = await store.dispatch(api.endpoints.getLegalTerms.initiate());

    expect(result.data).toEqual(STUB_LEGAL_TERMS);
    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledTimes(1);
  });

  it('getTransaction and lookUpTransaction pass their argument to the port', async () => {
    const { store, stub } = makeTestStore();
    const transaction = makeTransaction({ status: 'APPROVED' });
    stub.storeApi.getTransaction.mockResolvedValue(transaction);
    stub.storeApi.lookUpTransaction.mockResolvedValue(transaction);
    const query = { reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' };

    const byId = await store.dispatch(api.endpoints.getTransaction.initiate('tx-1'));
    const byQuery = await store.dispatch(api.endpoints.lookUpTransaction.initiate(query));

    expect(byId.data).toEqual(transaction);
    expect(byQuery.data).toEqual(transaction);
    expect(stub.storeApi.getTransaction).toHaveBeenCalledWith('tx-1', expect.any(AbortSignal));
    expect(stub.storeApi.lookUpTransaction).toHaveBeenCalledWith(query, expect.any(AbortSignal));
  });

  it('keeps the same refreshed transaction when it is read again with forceRefetch', async () => {
    const { store, stub } = makeTestStore();
    stub.storeApi.getTransaction
      .mockResolvedValueOnce(makeTransaction({ status: 'PENDING' }))
      .mockResolvedValueOnce(makeTransaction({ status: 'APPROVED' }));

    const first = await store.dispatch(api.endpoints.getTransaction.initiate('tx-1', { subscribe: false }));
    const second = await store.dispatch(
      api.endpoints.getTransaction.initiate('tx-1', { subscribe: false, forceRefetch: true }),
    );

    expect(first.data?.status).toBe('PENDING');
    expect(second.data?.status).toBe('APPROVED');
  });

  it('a port that fails leaves a serializable ApiError in the result', async () => {
    const { store, stub } = makeTestStore();
    stub.storeApi.listProducts.mockRejectedValue(new ConnectionError('timeout'));

    const result = await store.dispatch(api.endpoints.listProducts.initiate());

    expect(result.error).toEqual({ kind: 'connection', reason: 'timeout' });
    expect(result.data).toBeUndefined();
  });
});

describe('cancelling a query', () => {
  it('gives every port call the signal of the query, and aborting the query aborts it', () => {
    const { store, stub } = makeTestStore();
    let seen: AbortSignal | undefined;
    stub.storeApi.listProducts.mockImplementation((signal) => {
      seen = signal;
      return new Promise(() => undefined);
    });

    const query = store.dispatch(api.endpoints.listProducts.initiate());
    expect(seen).toBeInstanceOf(AbortSignal);
    expect(seen?.aborted).toBe(false);
    query.abort();

    expect(seen?.aborted).toBe(true);
  });

  it('passes the signal to the gateway as well', async () => {
    const { store, stub } = makeTestStore();

    await store.dispatch(api.endpoints.getLegalTerms.initiate());

    expect(stub.paymentGateway.getLegalTerms).toHaveBeenCalledWith(expect.any(AbortSignal));
  });
});

describe('toApiError', () => {
  it('a StoreApiError becomes a serializable ApiError with code and shortages', () => {
    const shortages = [{ productId: 'geisha-narino', available: 1 }];
    const error = new StoreApiError('OUT_OF_STOCK', 409, { shortages }, 'req-1');

    const apiError = toApiError(error);

    expect(apiError).toEqual({
      kind: 'api',
      code: 'OUT_OF_STOCK',
      status: 409,
      shortages,
      requestId: 'req-1',
    });
    expect(JSON.parse(JSON.stringify(apiError))).toEqual(apiError);
    expect(Object.keys(apiError)).not.toContain('message');
  });

  it('carries the new quote and the field, and leaves out what the error does not have', () => {
    expect(toApiError(new StoreApiError('AMOUNT_MISMATCH', 409, { quote: STUB_QUOTE }))).toEqual({
      kind: 'api',
      code: 'AMOUNT_MISMATCH',
      status: 409,
      quote: STUB_QUOTE,
      requestId: null,
    });
    expect(toApiError(new StoreApiError('VALIDATION_FAILED', 400, { field: 'customer.phone' }))).toEqual({
      kind: 'api',
      code: 'VALIDATION_FAILED',
      status: 400,
      field: 'customer.phone',
      requestId: null,
    });
    expect(Object.keys(toApiError(new StoreApiError('UNKNOWN', 500)))).toEqual([
      'kind',
      'code',
      'status',
      'requestId',
    ]);
  });

  it('ConnectionError and GatewayError keep their reason', () => {
    expect(toApiError(new ConnectionError('network'))).toEqual({ kind: 'connection', reason: 'network' });
    expect(toApiError(new ConnectionError('invalid-response'))).toEqual({
      kind: 'connection',
      reason: 'invalid-response',
    });
    expect(toApiError(new GatewayError('rejected'))).toEqual({ kind: 'gateway', reason: 'rejected' });
    expect(toApiError(new GatewayError('timeout'))).toEqual({ kind: 'gateway', reason: 'timeout' });
  });

  it('anything else is unexpected, without its message', () => {
    for (const thrown of [
      new Error('boom 4242424242424242'),
      'text',
      null,
      undefined,
      { code: 'OUT_OF_STOCK' },
    ]) {
      expect(toApiError(thrown)).toEqual({ kind: 'unexpected' });
    }
  });
});

describe('the store', () => {
  it('the serializability check stays silent', async () => {
    const { store, stub } = makeTestStore();
    stub.storeApi.quoteOrder.mockRejectedValueOnce(new StoreApiError('OUT_OF_STOCK', 409, { shortages: [] }));
    const current = makeCurrentPayment();

    await store.dispatch(api.endpoints.listProducts.initiate());
    await store.dispatch(api.endpoints.quoteOrder.initiate([{ productId: PINK, quantity: 2 }]));
    await store.dispatch(api.endpoints.getLegalTerms.initiate());
    await store.dispatch(api.endpoints.getTransaction.initiate('tx-1'));
    store.dispatch(appStarted());
    store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
    store.dispatch(
      cartActions.shortagesApplied({
        shortages: [{ productId: PINK, available: 1 }],
        products: [...FAKE_CATALOG],
      }),
    );
    store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 1 }));
    store.dispatch(
      checkoutActions.detailsSubmitted({
        delivery: {
          fullName: 'Ana Gómez',
          email: 'ana@example.com',
          phone: '3112345678',
          address: 'Calle 10 # 5-20',
          addressDetail: '',
          city: 'Medellín',
          region: 'Antioquia',
        },
        card: makeCardSummary(),
        acceptance: { acceptanceToken: 'a', personalAuthToken: 'p' },
        remember: true,
      }),
    );
    store.dispatch(paymentStarted(current));
    store.dispatch(
      paymentSettled({
        transaction: makeTransaction({ status: 'APPROVED' }),
        settledAt: 9_000,
        source: current.source,
        items: current.items,
      }),
    );
    store.dispatch(orderActions.queryChanged({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }));

    expect(loggedErrors()).toEqual([]);
  });
});
