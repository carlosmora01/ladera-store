import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { failureOf } from '../../support/failure-of';
import { createHttpStoreApi } from '../../../src/adapters/http/http-store-api.adapter';
import type { StoreApi } from '../../../src/ports/store-api.port';
import { scriptedFetch } from '../../support/scripted-fetch';
import { BASE, placeRequest, setup } from '../../support/store-api-views';

afterEach(() => {
  jest.useRealTimers();
});

describe('a signal from the caller', () => {
  it('aborts the request of each call', async () => {
    const calls: ((api: StoreApi, signal: AbortSignal) => Promise<unknown>)[] = [
      (api, signal) => api.listProducts(signal),
      (api, signal) => api.quoteOrder([{ productId: 'pink-bourbon-huila', quantity: 1 }], signal),
      (api, signal) => api.placeOrder(placeRequest, 'key-1', signal),
      (api, signal) => api.getTransaction('tx-1', signal),
      (api, signal) =>
        api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }, signal),
    ];

    for (const call of calls) {
      const { api, fetchFn } = setup([{ hangs: true }]);
      const controller = new AbortController();
      const pending = failureOf(call(api, controller.signal));
      expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(false);

      controller.abort();

      expect(await pending).toMatchObject({ reason: 'network' });
      expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(true);
    }
  });
});

describe('timeouts', () => {
  async function abortedAt(call: (api: StoreApi) => Promise<unknown>, ms: number) {
    jest.useFakeTimers();
    const { api, fetchFn } = setup([{ hangs: true }]);
    const pending = failureOf(call(api));
    await jest.advanceTimersByTimeAsync(ms - 1);
    const before = fetchFn.calls[0]?.init.signal?.aborted;
    await jest.advanceTimersByTimeAsync(1);
    return { before, after: fetchFn.calls[0]?.init.signal?.aborted, error: await pending };
  }

  it('placeOrder uses the 20 s timeout and the rest 10 s', async () => {
    const place = await abortedAt((api) => api.placeOrder(placeRequest, 'key-1'), 20_000);
    expect(place).toMatchObject({ before: false, after: true });
    expect(place.error).toMatchObject({ reason: 'timeout' });

    for (const call of [
      (api: StoreApi) => api.listProducts(),
      (api: StoreApi) => api.quoteOrder([{ productId: 'pink-bourbon-huila', quantity: 1 }]),
      (api: StoreApi) => api.getTransaction('x'),
      (api: StoreApi) => api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' }),
    ]) {
      const other = await abortedAt(call, 10_000);
      expect(other).toMatchObject({ before: false, after: true });
      expect(other.error).toMatchObject({ reason: 'timeout' });
    }
  });

  it('takes the timeouts from the options', async () => {
    jest.useFakeTimers();
    const fetchFn = scriptedFetch([{ hangs: true }]);
    const api = createHttpStoreApi({
      baseUrl: BASE,
      fetch: fetchFn,
      timeouts: { defaultMs: 500, placeOrderMs: 700 },
    });

    const pending = failureOf(api.placeOrder(placeRequest, 'key-1'));
    await jest.advanceTimersByTimeAsync(699);
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    expect(await pending).toMatchObject({ reason: 'timeout' });
  });

  it('a request that cannot reach the network is ConnectionError network', async () => {
    const { api } = setup([{ fails: new TypeError('Failed to fetch') }]);

    await expect(api.listProducts()).rejects.toMatchObject({ reason: 'network' });
  });
});
