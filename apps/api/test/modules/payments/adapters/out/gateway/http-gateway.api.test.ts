import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { HttpGatewayApi } from '../../../../../../src/modules/payments/adapters/out/gateway/http-gateway.api.js';
import { EnvGatewaySecrets } from '../../../../../../src/modules/payments/adapters/out/secrets/env-gateway.secrets.js';
import type { GatewayCreateTransaction } from '../../../../../../src/modules/payments/application/ports/gateway-api.port.js';
import { startGatewayStub, type GatewayStub } from '../../../../../support/gateway-stub.server.js';
import { GATEWAY_TRANSACTION, TEST_PUBLIC_KEY, TEST_SECRETS } from '../../../payments.fixtures.js';

const BODY: GatewayCreateTransaction = {
  acceptance_token: 'acceptance-token-for-tests',
  accept_personal_auth: 'personal-auth-token-for-tests',
  amount_in_cents: 32_790_000,
  currency: 'COP',
  signature: 'signature-for-tests',
  customer_email: 'ana@example.test',
  reference: 'LAD-7K2Q9DXM4P',
  payment_method: { type: 'CARD', token: 'tok_card_for_tests', installments: 3 },
  customer_data: { full_name: 'Ana María Restrepo', phone_number: '573001234567' },
};

describe('HttpGatewayApi against a local gateway stub', () => {
  let stub: GatewayStub;
  let api: HttpGatewayApi;

  beforeEach(async () => {
    stub = await startGatewayStub();
    api = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      secrets: new EnvGatewaySecrets(TEST_SECRETS),
      timeoutMs: 5_000,
    });
  });

  afterEach(async () => {
    await stub.close();
  });

  it('creates a transaction with the exact body and headers and answers it translated', async () => {
    stub.reply({ status: 201, body: { data: GATEWAY_TRANSACTION } });

    const result = await api.createTransaction(BODY);

    expect(result).toEqual({
      kind: 'ok',
      value: {
        id: 'charge-123',
        reference: 'LAD-7K2Q9DXM4P',
        status: 'PENDING',
        card: { brand: 'VISA', last4: '4242' },
      },
    });
    expect(stub.requests).toEqual([
      expect.objectContaining({ method: 'POST', url: '/v1/transactions', body: BODY }),
    ]);
    expect(stub.requests[0]?.headers).toMatchObject({
      authorization: 'Bearer private-key-for-tests',
      'content-type': 'application/json',
      accept: 'application/json',
    });
  });

  it('answers a 4xx as rejected, with the reason the gateway gives', async () => {
    stub.reply(
      {
        status: 422,
        body: { error: { type: 'INPUT_VALIDATION_ERROR', messages: { reference: ['Ya existe'] } } },
      },
      { status: 401, body: { error: { type: 'INVALID_ACCESS_TOKEN', reason: 'Bad token' } } },
      { status: 400, raw: 'not json' },
    );

    expect(await api.createTransaction(BODY)).toEqual({
      kind: 'rejected',
      status: 422,
      reason: 'INPUT_VALIDATION_ERROR: reference: Ya existe',
    });
    expect(await api.createTransaction(BODY)).toEqual({ kind: 'rejected', status: 401, reason: 'Bad token' });
    expect(await api.createTransaction(BODY)).toEqual({ kind: 'rejected', status: 400, reason: 'HTTP 400' });
  });

  it('answers a 5xx, a timeout or a network failure as unavailable', async () => {
    // Responde mucho después del tiempo límite de este cliente: el resultado no depende del reloj.
    const impatient = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      secrets: new EnvGatewaySecrets(TEST_SECRETS),
      timeoutMs: 100,
    });
    stub.reply(
      { status: 503, body: {} },
      { status: 201, body: { data: GATEWAY_TRANSACTION }, delayMs: 10_000 },
    );

    expect(await api.createTransaction(BODY)).toEqual({ kind: 'unavailable' });
    expect(await impatient.createTransaction(BODY)).toEqual({ kind: 'unavailable' });

    await stub.close();
    expect(await api.getTransaction('charge-123')).toEqual({ kind: 'unavailable' });
    stub = await startGatewayStub();
  });

  it('throws when a successful response does not have the expected shape', async () => {
    stub.reply(
      { status: 201, body: { data: { ...GATEWAY_TRANSACTION, status: 'SOMETHING_NEW' } } },
      { status: 200, body: { transaction: GATEWAY_TRANSACTION } },
      { status: 200, raw: '<html>' },
    );

    await expect(api.createTransaction(BODY)).rejects.toThrow('Unexpected response from the payment gateway');
    await expect(api.getTransaction('charge-123')).rejects.toThrow(
      'Unexpected response from the payment gateway',
    );
    await expect(api.getTransaction('charge-123')).rejects.toThrow(
      'Unexpected response from the payment gateway',
    );
  });

  it('gets a transaction by its id', async () => {
    stub.reply({ status: 200, body: { data: { ...GATEWAY_TRANSACTION, status: 'APPROVED' } } });

    expect(await api.getTransaction('charge/123')).toMatchObject({
      kind: 'ok',
      value: { status: 'APPROVED' },
    });
    expect(stub.requests[0]).toMatchObject({ method: 'GET', url: '/v1/transactions/charge%2F123' });
    expect(stub.requests[0]?.headers.authorization).toBe('Bearer private-key-for-tests');
  });

  it('finds a transaction by reference, or answers null when there is none', async () => {
    stub.reply({ status: 200, body: { data: [GATEWAY_TRANSACTION] } }, { status: 200, body: { data: [] } });

    expect(await api.findByReference('LAD-7K2Q9DXM4P')).toMatchObject({
      kind: 'ok',
      value: { id: 'charge-123' },
    });
    expect(await api.findByReference('LAD-0000000000')).toEqual({ kind: 'ok', value: null });
    expect(stub.requests.map((request) => request.url)).toEqual([
      '/v1/transactions?reference=LAD-7K2Q9DXM4P',
      '/v1/transactions?reference=LAD-0000000000',
    ]);
  });

  it('treats 404 and 405 on the lookup by reference as unsupported', async () => {
    stub.reply({ status: 404, body: {} }, { status: 405, body: {} });

    expect(await api.findByReference('LAD-7K2Q9DXM4P')).toEqual({ kind: 'unsupported' });
    expect(await api.findByReference('LAD-7K2Q9DXM4P')).toEqual({ kind: 'unsupported' });
  });

  it('treats a list that carries another reference as unsupported: the gateway ignored the filter', async () => {
    const other = { ...GATEWAY_TRANSACTION, id: 'charge-999', reference: 'LAD-0THER00000' };
    stub.reply(
      { status: 200, body: { data: [other] } },
      { status: 200, body: { data: [GATEWAY_TRANSACTION, other] } },
    );

    expect(await api.findByReference('LAD-7K2Q9DXM4P')).toEqual({ kind: 'unsupported' });
    expect(await api.findByReference('LAD-7K2Q9DXM4P')).toEqual({ kind: 'unsupported' });
  });

  it('accepts a base URL with a trailing slash', async () => {
    const trailing = new HttpGatewayApi({
      baseUrl: `${stub.baseUrl}/`,
      publicKey: TEST_PUBLIC_KEY,
      secrets: new EnvGatewaySecrets(TEST_SECRETS),
    });
    stub.reply({ status: 200, body: { data: GATEWAY_TRANSACTION } });

    await trailing.getTransaction('charge-123');

    expect(stub.requests[0]?.url).toBe('/v1/transactions/charge-123');
  });
});
