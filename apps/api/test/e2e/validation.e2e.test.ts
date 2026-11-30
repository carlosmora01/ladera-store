import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { GEISHA, anOrderBody, get, pay, post, startApi, type Api, type OrderBody } from './e2e.harness.js';

interface Failure {
  readonly error: {
    readonly code: string;
    readonly details?: { readonly issues: { path: string; message: string }[] };
  };
}

const pathsOf = (body: Failure): string[] => body.error.details?.issues.map((issue) => issue.path) ?? [];

describe('validation over HTTP', () => {
  let api: Api;

  beforeAll(async () => {
    api = await startApi();
  });

  afterAll(async () => {
    await api.app.close();
  });

  const base = anOrderBody();
  const invalidBodies: [string, string, OrderBody][] = [
    ['phone', 'customer.phone', { ...base, customer: { ...base.customer, phone: '2001234567' } }],
    ['email', 'customer.email', { ...base, customer: { ...base.customer, email: 'not-an-email' } }],
    ['one-word name', 'customer.fullName', { ...base, customer: { ...base.customer, fullName: 'Ana' } }],
    ['region', 'shipping.region', { ...base, shipping: { ...base.shipping, region: 'Narnia' } }],
    ['blank address', 'shipping.address', { ...base, shipping: { ...base.shipping, address: '  ' } }],
    ['0 bags', 'items.0.quantity', { ...base, items: [{ productId: GEISHA, quantity: 0 }] }],
    ['6 bags', 'items.0.quantity', { ...base, items: [{ productId: GEISHA, quantity: 6 }] }],
    [
      'repeated coffees',
      'items',
      {
        ...base,
        items: [
          { productId: GEISHA, quantity: 1 },
          { productId: GEISHA, quantity: 1 },
        ],
      },
    ],
    ['no coffees', 'items', { ...base, items: [] }],
    ['0 installments', 'payment.installments', { ...base, payment: { ...base.payment, installments: 0 } }],
    ['37 installments', 'payment.installments', { ...base, payment: { ...base.payment, installments: 37 } }],
    [
      'a long card token',
      'payment.cardToken',
      { ...base, payment: { ...base.payment, cardToken: 'x'.repeat(300) } },
    ],
  ];

  it.each(invalidBodies)('validation errors name the field: %s', async (_name, path, body) => {
    const response = await pay(api, body);

    expect(response.statusCode).toBe(400);
    const failure = response.json<Failure>();
    expect(failure.error.code).toBe('VALIDATION_FAILED');
    expect(pathsOf(failure)).toContain(path);
    expect(api.gateway.charges).toHaveLength(0);
  });

  it('rejects a field that the contract does not have, and does not echo its value', async () => {
    const response = await pay(api, { ...base, discount: 'SECRET-VALUE' });

    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain('SECRET-VALUE');
  });

  it('validation errors name the field: a body above 16 KB answers 413', async () => {
    const response = await pay(api, {
      ...base,
      customer: { ...base.customer, fullName: 'a '.repeat(10_000) },
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('POST /transactions needs an Idempotency-Key that is a UUID', async () => {
    const missing = await pay(api, base, {});
    const malformed = await pay(api, base, { 'idempotency-key': 'not-a-uuid' });

    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('answers MALFORMED_JSON for a body that is not JSON', async () => {
    const response = await api.app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quotes',
      headers: { 'content-type': 'application/json' },
      payload: '{"items": ',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'MALFORMED_JSON' } });
  });

  it('validates the quote, the lookup and the transaction id', async () => {
    const quote = await post(api, '/api/v1/checkout/quotes', { items: [{ productId: GEISHA, quantity: 9 }] });
    const lookup = await post(api, '/api/v1/transactions/lookup', { reference: 'LAD-1234567890' });
    const id = await get(api, '/api/v1/transactions/not-a-uuid');

    expect(pathsOf(quote.json<Failure>())).toContain('items.0.quantity');
    expect(pathsOf(lookup.json<Failure>())).toContain('email');
    expect(id.statusCode).toBe(400);
    expect(id.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('never leaves a stack trace or an internal path in an error', async () => {
    const responses = [
      await pay(api, { ...base, items: 'nope' }),
      await get(api, '/api/v1/transactions/not-a-uuid'),
      await get(api, '/api/v1/nowhere'),
    ];

    for (const response of responses) {
      expect(response.body).not.toMatch(/\bat \S+ \(|node_modules|\.ts:\d+/);
    }
  });
});
