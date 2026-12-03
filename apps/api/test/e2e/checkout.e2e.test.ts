import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import {
  ownerTransactionViewSchema,
  publicTransactionViewSchema,
  quoteViewSchema,
} from '../../src/modules/checkout/adapters/in/http/transaction.dto.js';
import {
  GEISHA,
  GEISHA_ORDER_TOTAL,
  PINK_BOURBON,
  anOrderBody,
  get,
  pay,
  post,
  startApi,
  stockOfGeisha,
  type Api,
} from './e2e.harness.js';

describe('checkout over HTTP (in-memory adapters)', () => {
  let api: Api;

  beforeEach(async () => {
    api = await startApi();
  });

  afterEach(async () => {
    await api.app.close();
  });

  it('quotes an order with the total in cents', async () => {
    const response = await post(api, '/api/v1/checkout/quotes', {
      items: [
        { productId: PINK_BOURBON, quantity: 2 },
        { productId: GEISHA, quantity: 1 },
      ],
    });

    expect(response.statusCode).toBe(200);
    const quote = quoteViewSchema.parse(response.json());
    expect(quote.vat).toEqual({ amountInCents: 4_408_000, currency: 'COP' });
    expect(quote.total).toEqual({ amountInCents: 28_798_000, currency: 'COP' });
    expect(quote.bags).toBe(3);
  });

  it('a quote answers 404 for an unknown coffee and 409 with what is available when it is short', async () => {
    const unknown = await post(api, '/api/v1/checkout/quotes', {
      items: [{ productId: 'nope', quantity: 1 }],
    });
    const short = await post(api, '/api/v1/checkout/quotes', { items: [{ productId: GEISHA, quantity: 5 }] });

    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({
      error: { code: 'PRODUCT_NOT_FOUND', requestId: expect.any(String) },
    });
    expect(short.statusCode).toBe(409);
    expect(short.json()).toMatchObject({
      error: { code: 'OUT_OF_STOCK', details: { shortages: [{ productId: GEISHA, available: 3 }] } },
    });
  });

  it('buys with a 4242 card: quote, pay, the order is approved and lookup shows the delivery', async () => {
    const quote = quoteViewSchema.parse(
      (await post(api, '/api/v1/checkout/quotes', { items: [{ productId: GEISHA, quantity: 2 }] })).json(),
    );

    const paid = await pay(api, anOrderBody({ expectedTotalInCents: quote.total.amountInCents }));

    expect(paid.statusCode).toBe(201);
    expect(paid.headers['idempotent-replayed']).toBeUndefined();
    const transaction = ownerTransactionViewSchema.parse(paid.json());
    expect(transaction).toMatchObject({ status: 'APPROVED', card: { brand: 'VISA', last4: '4242' } });
    expect(await stockOfGeisha(api)).toBe(1);

    const lookup = await post(api, '/api/v1/transactions/lookup', {
      reference: transaction.reference,
      email: 'ANA@example.com',
    });

    expect(lookup.statusCode).toBe(200);
    expect(ownerTransactionViewSchema.parse(lookup.json())).toMatchObject({
      id: transaction.id,
      delivery: {
        status: 'PREPARING',
        estimatedFrom: '2026-12-03T15:00:00.000Z',
        estimatedTo: '2026-12-07T15:00:00.000Z',
      },
    });
  });

  it('a 1111 card ends DECLINED and the stock comes back', async () => {
    const paid = await pay(api, anOrderBody({}, '1111'));

    expect(paid.statusCode).toBe(201);
    expect(ownerTransactionViewSchema.parse(paid.json())).toMatchObject({
      status: 'DECLINED',
      delivery: null,
    });
    expect(await stockOfGeisha(api)).toBe(3);
  });

  it('any other card ends ERROR and the stock comes back', async () => {
    const paid = await pay(api, anOrderBody({}, '0000'));

    expect(ownerTransactionViewSchema.parse(paid.json())).toMatchObject({ status: 'ERROR' });
    expect(await stockOfGeisha(api)).toBe(3);
  });

  it('a 0002 card stays PENDING and GET syncs it to APPROVED after 45 s', async () => {
    const paid = await pay(api, anOrderBody({}, '0002'));
    const { id } = ownerTransactionViewSchema.parse(paid.json());
    expect(paid.statusCode).toBe(201);
    expect(
      publicTransactionViewSchema.parse((await get(api, `/api/v1/transactions/${id}`)).json()).status,
    ).toBe('PENDING');

    api.clock.advance(45_000);
    const synced = await get(api, `/api/v1/transactions/${id}`);

    expect(publicTransactionViewSchema.parse(synced.json())).toMatchObject({
      status: 'APPROVED',
      delivery: { status: 'PREPARING', city: 'Bogotá' },
    });
  });

  it('the same Idempotency-Key replays with 200 and Idempotent-Replayed', async () => {
    const headers = { 'idempotency-key': randomUUID() };
    const body = anOrderBody();

    const first = await pay(api, body, headers);
    const second = await pay(api, body, headers);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.json()).toEqual(first.json());
    expect(api.charges()).toBe(1);
  });

  it('the same Idempotency-Key with another body answers 422', async () => {
    const headers = { 'idempotency-key': randomUUID() };
    await pay(api, anOrderBody(), headers);

    const other = await pay(
      api,
      anOrderBody({
        items: [{ productId: PINK_BOURBON, quantity: 1 }],
        expectedTotalInCents: 6_800_000 + 1_292_000 + 1_190_000,
      }),
      headers,
    );

    expect(other.statusCode).toBe(422);
    expect(other.json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } });
  });

  it('a stale expected total answers 409 AMOUNT_MISMATCH with the new quote', async () => {
    const response = await pay(api, anOrderBody({ expectedTotalInCents: GEISHA_ORDER_TOTAL - 100 }));

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: {
        code: 'AMOUNT_MISMATCH',
        details: { quote: { total: { amountInCents: GEISHA_ORDER_TOTAL } } },
      },
    });
    expect(api.charges()).toBe(0);
    expect(await stockOfGeisha(api)).toBe(3);
  });

  it("two parallel payments for Geisha's last 3 bags: one 201, one 409 OUT_OF_STOCK", async () => {
    const threeBags = anOrderBody({
      items: [{ productId: GEISHA, quantity: 3 }],
      expectedTotalInCents: 3 * 9_600_000 + 5_472_000 + 1_190_000,
    });

    const responses = await Promise.all([pay(api, threeBags), pay(api, threeBags)]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    const loser = responses.find((response) => response.statusCode === 409);
    expect(loser?.json()).toMatchObject({
      error: { code: 'OUT_OF_STOCK', details: { shortages: [{ productId: GEISHA, available: 0 }] } },
    });
    expect(await stockOfGeisha(api)).toBe(0);
  });

  it('GET /transactions/{id} masks the email and hides the address', async () => {
    const { id } = ownerTransactionViewSchema.parse((await pay(api, anOrderBody())).json());

    const response = await get(api, `/api/v1/transactions/${id}`);

    expect(response.statusCode).toBe(200);
    expect(publicTransactionViewSchema.parse(response.json()).email).toBe('a***@example.com');
    for (const personal of ['Carrera 7', 'Torre B', '3001234567', 'Ana María', 'ana@example.com']) {
      expect(response.body).not.toContain(personal);
    }
  });

  it('GET of an unknown transaction answers 404 TRANSACTION_NOT_FOUND', async () => {
    const response = await get(api, `/api/v1/transactions/${randomUUID()}`);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: 'TRANSACTION_NOT_FOUND' } });
  });

  it('lookup with a wrong email answers the same 404 as an unknown reference', async () => {
    const { reference } = ownerTransactionViewSchema.parse((await pay(api, anOrderBody())).json());

    const wrongEmail = await post(api, '/api/v1/transactions/lookup', {
      reference,
      email: 'otra@example.com',
    });
    const unknown = await post(api, '/api/v1/transactions/lookup', {
      reference: 'LAD-ZZZZZZZZZZ',
      email: 'ana@example.com',
    });

    expect(wrongEmail.statusCode).toBe(404);
    expect(unknown.statusCode).toBe(404);
    const [first, second] = [
      wrongEmail.json<{ error: Record<string, unknown> }>(),
      unknown.json<{ error: Record<string, unknown> }>(),
    ];
    expect({ ...first.error, requestId: '' }).toEqual({ ...second.error, requestId: '' });
  });

  it('every response carries Cache-Control: no-store and the request id', async () => {
    const responses = [
      await get(api, '/api/v1/health'),
      await get(api, '/api/v1/products'),
      await pay(api, anOrderBody()),
      await get(api, '/api/v1/nowhere'),
    ];

    for (const response of responses) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-request-id']).toEqual(expect.any(String));
    }
  });
});
