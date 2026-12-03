import { describe, expect, it } from '@jest/globals';

import { failureOf } from '../../support/failure-of';
import { ConnectionError, StoreApiError } from '../../../src/ports/port.errors';
import { sentJson } from '../../support/scripted-fetch';
import {
  errorBody,
  money,
  ownerTransactionView,
  placeRequest,
  quoteView,
  setup,
} from '../../support/store-api-views';

describe('placeOrder', () => {
  it('placeOrder sends Idempotency-Key and the body; 201 is not a replay', async () => {
    const { api, fetchFn } = setup([{ status: 201, json: { ...ownerTransactionView, status: 'PENDING' } }]);

    const placed = await api.placeOrder(placeRequest, 'key-1');

    expect(placed.replayed).toBe(false);
    expect(placed.transaction).toMatchObject({ id: ownerTransactionView.id, status: 'PENDING' });
    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/transactions');
    expect(call?.init).toMatchObject({
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1', 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    expect(sentJson(call)).toEqual(placeRequest);
  });

  it('200 with Idempotent-Replayed true is a replay', async () => {
    const { api } = setup([
      { status: 200, json: ownerTransactionView, headers: { 'Idempotent-Replayed': 'true' } },
    ]);

    expect((await api.placeOrder(placeRequest, 'key-1')).replayed).toBe(true);
  });

  it('a 200 without the replay header is not a replay', async () => {
    const { api } = setup([{ status: 200, json: ownerTransactionView }]);

    expect((await api.placeOrder(placeRequest, 'key-1')).replayed).toBe(false);
  });

  it('409 OUT_OF_STOCK carries the shortages', async () => {
    const shortages = [
      { productId: 'geisha-narino', available: 1 },
      { productId: 'sidra-antioquia', available: 0 },
    ];
    const { api } = setup([{ status: 409, json: errorBody('OUT_OF_STOCK', { shortages }) }]);

    const error = await failureOf(api.placeOrder(placeRequest, 'key-1'));

    expect(error).toBeInstanceOf(StoreApiError);
    expect(error).toMatchObject({
      code: 'OUT_OF_STOCK',
      status: 409,
      requestId: 'req-1',
      details: { shortages },
    });
  });

  it('409 AMOUNT_MISMATCH carries the new quote in cents', async () => {
    const { api } = setup([{ status: 409, json: errorBody('AMOUNT_MISMATCH', { quote: quoteView }) }]);

    const error = await failureOf(api.placeOrder(placeRequest, 'key-1'));

    expect(error).toMatchObject({
      code: 'AMOUNT_MISMATCH',
      status: 409,
      details: {
        quote: { totalInCents: 28_798_000, productsInCents: 23_200_000, vatInCents: 4_408_000, bags: 3 },
      },
    });
  });

  it('422 IDEMPOTENCY_KEY_REUSED', async () => {
    const { api } = setup([{ status: 422, json: errorBody('IDEMPOTENCY_KEY_REUSED') }]);

    await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
      status: 422,
      details: {},
    });
  });

  it('400 VALIDATION_FAILED with its field', async () => {
    const issues = [
      { path: 'customer.phone', message: 'Invalid phone' },
      { path: 'shipping.region', message: 'Invalid region' },
    ];
    const { api } = setup([{ status: 400, json: errorBody('VALIDATION_FAILED', { issues }) }]);

    await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      details: { field: 'customer.phone' },
    });
  });

  it('400 INVALID_ORDER with its field', async () => {
    const { api } = setup([{ status: 400, json: errorBody('INVALID_ORDER', { field: 'shipping.region' }) }]);

    await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
      code: 'INVALID_ORDER',
      details: { field: 'shipping.region' },
    });
  });

  it('keeps the code and drops details that do not have the expected shape', async () => {
    const { api } = setup([
      { status: 409, json: errorBody('OUT_OF_STOCK', { shortages: 'many' }) },
      { status: 409, json: errorBody('AMOUNT_MISMATCH') },
      { status: 400, json: errorBody('VALIDATION_FAILED', { issues: [] }) },
    ]);

    for (const code of ['OUT_OF_STOCK', 'AMOUNT_MISMATCH', 'VALIDATION_FAILED']) {
      await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({ code, details: {} });
    }
  });

  it('an unknown code is UNKNOWN and keeps the requestId', async () => {
    const { api } = setup([{ status: 418, json: errorBody('SOMETHING_NEW', undefined, 'req-9') }]);

    const error = await failureOf(api.placeOrder(placeRequest, 'key-1'));

    expect(error).toBeInstanceOf(StoreApiError);
    expect(error).toMatchObject({ code: 'UNKNOWN', status: 418, requestId: 'req-9' });
  });

  it('a 500 with an error envelope keeps its status so the payment can tell it from a definitive answer', async () => {
    const { api } = setup([{ status: 500, json: errorBody('INTERNAL_ERROR') }]);

    await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
      code: 'UNKNOWN',
      status: 500,
    });
  });

  it('a 503 without an error envelope is a ConnectionError', async () => {
    const { api } = setup([
      { status: 503, json: { message: 'Service Unavailable' } },
      { status: 503, json: {} },
      { status: 502, json: null },
    ]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const error = await failureOf(api.placeOrder(placeRequest, 'key-1'));
      expect(error).toBeInstanceOf(ConnectionError);
      expect(error).toMatchObject({ reason: 'invalid-response' });
    }
  });

  it('an HTML 404 is invalid-response, never not-found', async () => {
    const { api } = setup([
      {
        status: 404,
        text: '<!doctype html><html><body>Not found</body></html>',
        headers: { 'content-type': 'text/html' },
      },
    ]);

    const error = await failureOf(api.getTransaction('0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e'));

    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'invalid-response' });
  });

  it('a reference that is not LAD- and ten Crockford characters, or a card last4 that is not four digits, is invalid-response', async () => {
    const { api } = setup([
      { status: 201, json: { ...ownerTransactionView, reference: 'LAD-7K2Q9DXM4I' } },
      { status: 201, json: { ...ownerTransactionView, reference: 'lad-7k2q9dxm4p' } },
      { status: 201, json: { ...ownerTransactionView, reference: 'ORDER-1' } },
      { status: 201, json: { ...ownerTransactionView, card: { brand: 'VISA', last4: '42' } } },
      { status: 201, json: { ...ownerTransactionView, card: { brand: 'VISA', last4: 'abcd' } } },
      { status: 201, json: { ...ownerTransactionView, card: { brand: 'VISA', last4: '42424' } } },
    ]);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
        reason: 'invalid-response',
      });
    }
  });

  it('a 2xx that does not match the schema is invalid-response', async () => {
    const { api } = setup([
      { status: 201, json: { ...ownerTransactionView, status: 'WEIRD' } },
      { status: 201, json: { ...ownerTransactionView, createdAt: 'yesterday' } },
      { status: 201, json: { ...ownerTransactionView, total: money(-1) } },
    ]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(api.placeOrder(placeRequest, 'key-1')).rejects.toMatchObject({
        reason: 'invalid-response',
      });
    }
  });
});

describe('what the errors say', () => {
  it('error messages never contain the email or the card token', async () => {
    const leaky = {
      error: {
        code: 'TRANSACTION_NOT_FOUND',
        message: 'No transaction for ana@example.com',
        details: { email: 'ana@example.com', cardToken: 'tok_fake_abcd1234_4242' },
        requestId: 'req-1',
      },
    };
    const { api } = setup([
      { status: 404, json: leaky },
      {
        status: 400,
        json: errorBody('VALIDATION_FAILED', {
          issues: [{ path: 'customer.email', message: 'ana@example.com' }],
        }),
      },
      { fails: new TypeError('Failed to fetch https://example.com/?email=ana@example.com') },
    ]);

    const errors = [
      await failureOf(api.lookUpTransaction({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' })),
      await failureOf(api.placeOrder(placeRequest, 'key-1')),
      await failureOf(api.placeOrder(placeRequest, 'key-2')),
    ];

    for (const error of errors) {
      const text = `${error.message} ${error.stack ?? ''} ${JSON.stringify(error)}`;
      expect(text).not.toContain('ana@example.com');
      expect(text).not.toContain('tok_fake_abcd1234_4242');
    }
  });
});
