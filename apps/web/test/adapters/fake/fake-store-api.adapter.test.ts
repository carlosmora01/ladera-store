import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { FAKE_CATALOG } from '../../../src/adapters/fake/fake-catalog.seed';
import { REFERENCE_PATTERN } from '../../../src/domain/reference';
import { StoreApiError } from '../../../src/ports/port.errors';
import {
  CATURRA,
  GEISHA,
  PINK,
  SIDRA,
  UUID_V4,
  pinkOnly,
  requestFor,
  setup,
  stockOf,
} from '../../support/fake-store-harness';

afterEach(() => {
  jest.useRealTimers();
});

describe('catalog and quotes', () => {
  it('lists six coffees with Caturra Natural sold out and Pink Bourbon at 6 800 000 cents', async () => {
    const products = await setup().api.listProducts();

    expect(products).toHaveLength(6);
    expect(products.find((product) => product.id === CATURRA)?.stock).toBe(0);
    expect(products.find((product) => product.id === PINK)?.priceInCents).toBe(6_800_000);
    expect(products).toEqual(FAKE_CATALOG);
    expect(products.map((product) => product.image)).toEqual(
      products.map((product) => `/products/${product.id}.webp`),
    );
  });

  it('quotes 2 Pink Bourbon and 1 Geisha at 24 390 000 cents', async () => {
    const quote = await setup().api.quoteOrder([
      { productId: PINK, quantity: 2 },
      { productId: GEISHA, quantity: 1 },
    ]);

    expect(quote).toEqual({
      lines: [
        {
          productId: PINK,
          name: 'Pink Bourbon',
          quantity: 2,
          unitPriceInCents: 6_800_000,
          lineTotalInCents: 13_600_000,
        },
        {
          productId: GEISHA,
          name: 'Geisha',
          quantity: 1,
          unitPriceInCents: 9_600_000,
          lineTotalInCents: 9_600_000,
        },
      ],
      bags: 3,
      productsInCents: 23_200_000,
      vatInCents: 4_408_000,
      baseFeeInCents: 290_000,
      deliveryFeeInCents: 900_000,
      totalInCents: 28_798_000,
    });
  });

  it('rejects Geisha × 4 with OUT_OF_STOCK and every shortage', async () => {
    const { api } = setup();

    await expect(api.quoteOrder([{ productId: GEISHA, quantity: 4 }])).rejects.toMatchObject({
      code: 'OUT_OF_STOCK',
      status: 409,
      details: { shortages: [{ productId: 'geisha-narino', available: 3 }] },
    });

    api.setStock(SIDRA, 1);
    await expect(
      api.quoteOrder([
        { productId: GEISHA, quantity: 4 },
        { productId: SIDRA, quantity: 2 },
        { productId: PINK, quantity: 1 },
      ]),
    ).rejects.toMatchObject({
      code: 'OUT_OF_STOCK',
      details: {
        shortages: [
          { productId: GEISHA, available: 3 },
          { productId: SIDRA, available: 1 },
        ],
      },
    });
  });

  it('rejects an unknown coffee, 6 bags and repeated coffees', async () => {
    const { api } = setup();

    await expect(api.quoteOrder([{ productId: 'gone-coffee', quantity: 1 }])).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      status: 404,
    });
    await expect(api.quoteOrder([{ productId: PINK, quantity: 6 }])).rejects.toMatchObject({
      code: 'INVALID_ORDER',
      status: 400,
      details: { field: 'items' },
    });
    await expect(
      api.quoteOrder([
        { productId: PINK, quantity: 1 },
        { productId: PINK, quantity: 1 },
      ]),
    ).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    await expect(api.quoteOrder([])).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    await expect(api.quoteOrder([{ productId: PINK, quantity: 0 }])).rejects.toMatchObject({
      code: 'INVALID_ORDER',
    });
  });

  it('starts from the stock given in the options', async () => {
    const { api } = setup({ stock: { [PINK]: 2 } });
    expect(await stockOf(api, PINK)).toBe(2);
    expect(await stockOf(api, GEISHA)).toBe(3);
  });

  it('waits latencyMs before answering', async () => {
    jest.useFakeTimers();
    const { api } = setup({ latencyMs: 300 });
    let answered = false;
    const pending = api.listProducts().then(() => {
      answered = true;
    });

    await jest.advanceTimersByTimeAsync(299);
    expect(answered).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await pending;
    expect(answered).toBe(true);
  });
});

describe('placeOrder', () => {
  it('creates a PENDING transaction and reserves the stock', async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);

    const { transaction, replayed } = await api.placeOrder(request, 'key-1');

    expect(replayed).toBe(false);
    expect(transaction.status).toBe('PENDING');
    expect(transaction.id).toMatch(UUID_V4);
    expect(transaction.reference).toMatch(REFERENCE_PATTERN);
    expect(transaction).toMatchObject({
      bags: 2,
      totalInCents: 17_374_000,
      installments: 3,
      card: null,
      delivery: null,
      customer: { email: 'ana@example.com', fullName: 'Ana Gómez' },
    });
    expect(await stockOf(api, PINK)).toBe(22);
  });

  it('a stale expected total answers AMOUNT_MISMATCH with the new quote and reserves nothing', async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);
    api.setPrice(PINK, 7_000_000);

    const error = await api.placeOrder(request, 'key-1').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(StoreApiError);
    expect(error).toMatchObject({
      code: 'AMOUNT_MISMATCH',
      status: 409,
      details: { quote: { totalInCents: 17_850_000, productsInCents: 14_000_000 } },
    });
    expect(await stockOf(api, PINK)).toBe(24);
    expect(api.transactions()).toEqual([]);
  });

  it('the same key and body replays one transaction', async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);

    const first = await api.placeOrder(request, 'key-1');
    const second = await api.placeOrder(request, 'key-1');

    expect(second.replayed).toBe(true);
    expect(second.transaction.id).toBe(first.transaction.id);
    expect(api.transactions()).toHaveLength(1);
    expect(await stockOf(api, PINK)).toBe(22);
  });

  it('the same key with another body answers IDEMPOTENCY_KEY_REUSED', async () => {
    const { api } = setup();
    await api.placeOrder(await requestFor(api, pinkOnly), 'key-1');
    const other = await requestFor(api, [{ productId: PINK, quantity: 3 }]);

    await expect(api.placeOrder(other, 'key-1')).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
      status: 422,
    });
    expect(api.transactions()).toHaveLength(1);
  });

  it('checks the key before the stock and the total: a replay survives a sold-out coffee', async () => {
    const { api } = setup();
    const allGeisha = await requestFor(api, [{ productId: GEISHA, quantity: 3 }]);
    const first = await api.placeOrder(allGeisha, 'key-1');
    expect(await stockOf(api, GEISHA)).toBe(0);

    const replay = await api.placeOrder(allGeisha, 'key-1');
    expect(replay).toEqual({ transaction: first.transaction, replayed: true });

    const staleTotal = { ...allGeisha, expectedTotalInCents: 1 };
    await expect(api.placeOrder(staleTotal, 'key-1')).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('asks for an idempotency key', async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);
    await expect(api.placeOrder(request, '  ')).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      status: 400,
    });
  });

  it('rejects a body that is no longer valid before it takes any stock', async () => {
    const { api } = setup();
    const request = await requestFor(api, pinkOnly);
    api.setStock(PINK, 1);

    await expect(api.placeOrder(request, 'key-1')).rejects.toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { shortages: [{ productId: PINK, available: 1 }] },
    });
    expect(api.transactions()).toEqual([]);
  });
});

describe('getLegalTerms', () => {
  it('gives both contracts with https permalinks and tokens that never repeat', async () => {
    const { api } = setup();

    const first = await api.getLegalTerms();
    const second = await api.getLegalTerms();

    expect(first.endUserPolicy.permalink).toMatch(/^https:\/\/example\.com\/legal\/.+-de-prueba\.pdf$/);
    expect(first.personalDataAuth.permalink).toMatch(/^https:\/\/example\.com\/legal\/.+-de-prueba\.pdf$/);
    expect(first.endUserPolicy.token).toMatch(/^fake-end-user-policy-.+/);
    expect(first.personalDataAuth.token).toMatch(/^fake-personal-data-auth-.+/);
    expect(second.endUserPolicy.token).not.toBe(first.endUserPolicy.token);
    expect(second.personalDataAuth.token).not.toBe(first.personalDataAuth.token);
  });

  it("failNext('getLegalTerms') is a network error once", async () => {
    const { api } = setup();
    api.failNext('getLegalTerms');

    await expect(api.getLegalTerms()).rejects.toMatchObject({ reason: 'network' });
    await expect(api.getLegalTerms()).resolves.toBeDefined();
  });

  it('an aborted signal fails as a network error', async () => {
    const { api } = setup();
    const controller = new AbortController();
    controller.abort();

    await expect(api.getLegalTerms(controller.signal)).rejects.toMatchObject({ reason: 'network' });
  });
});
