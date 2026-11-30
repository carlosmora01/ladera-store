/**
 * Contrato en vivo: recorre el adaptador HTTP real contra un API en marcha. Se salta si no hay
 * `API_CONTRACT_URL`; para correrlo:
 *
 *   npm run dev -w apps/api
 *   API_CONTRACT_URL=http://localhost:3000/api/v1 npm run test -w apps/web -- test/contract
 */
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { request as secureRequest } from 'node:https';

import { describe, expect, it } from '@jest/globals';

import { createHttpStoreApi } from '../../src/adapters/http/http-store-api.adapter';
import type { FetchLike } from '../../src/adapters/http/fetch-json';
import type { PlaceOrderRequest } from '../../src/domain/checkout';
import { isReference } from '../../src/domain/reference';
import { StoreApiError } from '../../src/ports/port.errors';

const baseUrl = process.env.API_CONTRACT_URL;

/** Un `fetch` sobre `node:http`: la prueba en vivo no depende del `fetch` global que reemplaza `setup-tests`. */
const httpFetch: FetchLike = (url, init) =>
  new Promise((resolve, reject) => {
    const send = url.startsWith('https:') ? secureRequest : request;
    const call = send(
      url,
      {
        method: init.method,
        headers: init.headers as Record<string, string>,
        signal: init.signal ?? undefined,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          const headers = new Headers();
          for (const [name, value] of Object.entries(response.headers)) {
            if (typeof value === 'string') headers.set(name, value);
          }
          const status = response.statusCode ?? 0;
          resolve(new Response(status === 204 ? null : Buffer.concat(chunks), { status, headers }));
        });
      },
    );
    call.on('error', reject);
    if (typeof init.body === 'string') call.write(init.body);
    call.end();
  });

const COFFEE = 'castillo-honey-tolima';
const UNIT_PRICE = 5_200_000;
const FEES = 290_000 + 900_000;

const order = (overrides: Partial<PlaceOrderRequest> = {}, card = '4242'): PlaceOrderRequest => ({
  items: [{ productId: COFFEE, quantity: 1 }],
  expectedTotalInCents: UNIT_PRICE + FEES,
  customer: { fullName: 'Ana María Torres', email: 'ana.contract@example.com', phone: '3001234567' },
  shipping: {
    address: 'Carrera 7 # 71-21',
    addressDetail: 'Torre B, apto 502',
    city: 'Bogotá',
    region: 'Bogotá D. C.',
  },
  payment: {
    cardToken: `tok_fake_abcd1234_${card}`,
    installments: 3,
    acceptanceToken: 'fake-end-user-policy',
    personalAuthToken: 'fake-personal-data-auth',
  },
  ...overrides,
});

const live = baseUrl === undefined ? describe.skip : describe;

live('the HTTP store API against a running backend', () => {
  const api = createHttpStoreApi({ baseUrl: baseUrl ?? '', fetch: httpFetch });
  const failure = (promise: Promise<unknown>): Promise<unknown> =>
    promise.then(
      () => undefined,
      (error: unknown) => error,
    );

  it('lists the six coffees, quotes, pays, replays, reads and looks the order up', async () => {
    const products = await api.listProducts();
    expect(products).toHaveLength(6);
    expect(products.find((product) => product.id === COFFEE)).toMatchObject({ priceInCents: UNIT_PRICE });

    const quote = await api.quoteOrder([{ productId: COFFEE, quantity: 1 }]);
    expect(quote.totalInCents).toBe(UNIT_PRICE + FEES);

    const key = randomUUID();
    const placed = await api.placeOrder(order({ expectedTotalInCents: quote.totalInCents }), key);
    expect(placed.replayed).toBe(false);
    expect(isReference(placed.transaction.reference)).toBe(true);
    expect(placed.transaction).toMatchObject({
      status: 'APPROVED',
      card: { brand: 'VISA', last4: '4242' },
      customer: { email: 'ana.contract@example.com', fullName: 'Ana María Torres' },
      delivery: { status: 'PREPARING', city: 'Bogotá', region: 'Bogotá D. C.' },
    });

    const replay = await api.placeOrder(order(), key);
    expect(replay.replayed).toBe(true);
    expect(replay.transaction.id).toBe(placed.transaction.id);

    const read = await api.getTransaction(placed.transaction.id);
    expect(read).toMatchObject({ id: placed.transaction.id, delivery: { city: 'Bogotá', address: null } });
    expect(read.customer).toEqual({ email: 'a***@example.com', fullName: null });

    const found = await api.lookUpTransaction({
      reference: placed.transaction.reference,
      email: 'ANA.contract@example.com',
    });
    expect(found.delivery?.address).toBe('Carrera 7 # 71-21');
  });

  it('the same Idempotency-Key with another body is IDEMPOTENCY_KEY_REUSED', async () => {
    const key = randomUUID();
    await api.placeOrder(order(), key);

    const error = await failure(
      api.placeOrder(
        order({ items: [{ productId: COFFEE, quantity: 2 }], expectedTotalInCents: 2 * UNIT_PRICE + FEES }),
        key,
      ),
    );

    expect(error).toBeInstanceOf(StoreApiError);
    expect(error).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', status: 422 });
  });

  it('a stale total is AMOUNT_MISMATCH with the new quote, and a short coffee is OUT_OF_STOCK', async () => {
    const mismatch = await failure(api.placeOrder(order({ expectedTotalInCents: 1_000 }), randomUUID()));
    const short = await failure(api.quoteOrder([{ productId: 'caturra-natural-cauca', quantity: 1 }]));

    expect(mismatch).toMatchObject({
      code: 'AMOUNT_MISMATCH',
      status: 409,
      details: { quote: { totalInCents: UNIT_PRICE + FEES } },
    });
    expect(short).toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { shortages: [{ productId: 'caturra-natural-cauca', available: 0 }] },
    });
  });

  it('an invalid phone names its field, and a declined card ends DECLINED', async () => {
    const invalid = await failure(
      api.placeOrder(
        order({ customer: { fullName: 'Ana María Torres', email: 'ana@example.com', phone: '2001234567' } }),
        randomUUID(),
      ),
    );
    const declined = await api.placeOrder(order({}, '1111'), randomUUID());

    expect(invalid).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'customer.phone' } });
    expect(declined.transaction).toMatchObject({ status: 'DECLINED', delivery: null });
  });

  it('an unknown transaction is TRANSACTION_NOT_FOUND', async () => {
    const error = await failure(api.getTransaction('0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e'));

    expect(error).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', status: 404 });
  });
});
