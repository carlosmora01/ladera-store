import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { HttpGatewayApi } from '../../../../../src/modules/payments/adapters/out/gateway/http-gateway.api.js';
import { EnvGatewaySecrets } from '../../../../../src/modules/payments/adapters/out/secrets/env-gateway.secrets.js';
import { ChargeCard } from '../../../../../src/modules/payments/application/use-cases/charge-card.use-case.js';
import { NodeHasher } from '../../../../../src/shared/adapters/out/node.hasher.js';
import { startGatewayStub, type GatewayStub } from '../../../../support/gateway-stub.server.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';
import {
  CHARGE_REQUEST,
  GATEWAY_TRANSACTION,
  TEST_PUBLIC_KEY,
  TEST_SECRETS,
} from '../../payments.fixtures.js';

// sha256('LAD-7K2Q9DXM4P' + '32790000' + 'COP' + 'integrity-secret-for-tests')
const EXPECTED_SIGNATURE = '3a573697495ec1e6862e106f68f2f9918516db568c474caefb1987d19d3bf99f';

describe('ChargeCard', () => {
  let stub: GatewayStub;
  let chargeCard: ChargeCard;
  let impatientChargeCard: ChargeCard;
  let logger: MemoryLogger;

  beforeEach(async () => {
    stub = await startGatewayStub();
    logger = new MemoryLogger();
    const secrets = new EnvGatewaySecrets(TEST_SECRETS);
    const api = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      secrets,
      timeoutMs: 5_000,
    });
    chargeCard = new ChargeCard(api, secrets, new NodeHasher(), logger);
    const impatient = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      secrets,
      timeoutMs: 100,
    });
    impatientChargeCard = new ChargeCard(impatient, secrets, new NodeHasher(), logger);
  });

  afterEach(async () => {
    await stub.close();
  });

  it('signs with the integrity secret and sends the acceptance tokens', async () => {
    stub.reply({ status: 201, body: { data: GATEWAY_TRANSACTION } });

    const outcome = await chargeCard.execute(CHARGE_REQUEST);

    expect(outcome).toEqual({
      kind: 'accepted',
      chargeId: 'charge-123',
      status: 'PENDING',
      card: { brand: 'VISA', last4: '4242' },
    });
    expect(stub.requests[0]?.body).toEqual({
      acceptance_token: 'acceptance-token-for-tests',
      accept_personal_auth: 'personal-auth-token-for-tests',
      amount_in_cents: 32_790_000,
      currency: 'COP',
      signature: EXPECTED_SIGNATURE,
      customer_email: 'ana@example.test',
      reference: 'LAD-7K2Q9DXM4P',
      payment_method: { type: 'CARD', token: 'tok_card_for_tests', installments: 3 },
      customer_data: { full_name: 'Ana María Restrepo', phone_number: '573001234567' },
    });
  });

  it('maps 422 to rejected', async () => {
    stub.reply({
      status: 422,
      body: { error: { type: 'INPUT_VALIDATION_ERROR', reason: 'The card token expired' } },
    });

    expect(await chargeCard.execute(CHARGE_REQUEST)).toEqual({
      kind: 'rejected',
      reason: 'The card token expired',
    });
  });

  it('maps timeout and 500 to unknown', async () => {
    stub.reply(
      { status: 500, body: {} },
      { status: 201, body: { data: GATEWAY_TRANSACTION }, delayMs: 10_000 },
    );

    expect(await chargeCard.execute(CHARGE_REQUEST)).toEqual({ kind: 'unknown' });
    expect(await impatientChargeCard.execute(CHARGE_REQUEST)).toEqual({ kind: 'unknown' });
  });

  it('answers an immediate final status as it came', async () => {
    stub.reply({
      status: 201,
      body: { data: { ...GATEWAY_TRANSACTION, status: 'DECLINED', payment_method: null } },
    });

    expect(await chargeCard.execute(CHARGE_REQUEST)).toEqual({
      kind: 'accepted',
      chargeId: 'charge-123',
      status: 'DECLINED',
    });
  });

  it('maps a malformed answer to unknown', async () => {
    stub.reply(
      { status: 201, body: { data: { ...GATEWAY_TRANSACTION, status: 'SOMETHING_NEW' } } },
      { status: 200, raw: '<html>' },
    );

    expect(await chargeCard.execute(CHARGE_REQUEST)).toEqual({ kind: 'unknown' });
    expect(await chargeCard.execute(CHARGE_REQUEST)).toEqual({ kind: 'unknown' });
    expect(logger.at('warn').map((entry) => entry.message)).toEqual([
      'payment gateway gave an unusable answer to a charge',
      'payment gateway gave an unusable answer to a charge',
    ]);
    expect(logger.at('warn')[0]?.context).toEqual({
      reference: 'LAD-7K2Q9DXM4P',
      error: 'Unexpected response from the payment gateway (data.status).',
    });
    expect(JSON.stringify(logger.entries)).not.toMatch(/ana@example.test|tok_card_for_tests|Ana María/);
  });

  it('rejects without sending anything when the integrity secret cannot be read', async () => {
    const broken = new ChargeCard(
      {
        getMerchantTerms: () => Promise.reject(new Error('not used')),
        createTransaction: () => Promise.reject(new Error('not reached')),
        getTransaction: () => Promise.reject(new Error('not used')),
        findByReference: () => Promise.reject(new Error('not used')),
      },
      {
        privateKey: () => Promise.resolve('k'),
        integritySecret: () => Promise.reject(new Error('SSM is down')),
        eventsSecret: () => Promise.resolve('e'),
      },
      new NodeHasher(),
      logger,
    );

    expect(await broken.execute(CHARGE_REQUEST)).toEqual({
      kind: 'rejected',
      reason: 'The store could not sign the payment, so it was not sent.',
    });
    expect(stub.requests).toHaveLength(0);
    expect(logger.at('error')).toEqual([
      {
        level: 'error',
        message: 'the integrity secret could not be read; the charge was not sent',
        context: { reference: 'LAD-7K2Q9DXM4P', error: 'SSM is down' },
      },
    ]);
  });

  it.each([
    [422, 'warn'],
    [400, 'warn'],
    [401, 'error'],
    [403, 'error'],
  ] as const)('logs a %i rejection as %s, with the reference and status only', async (status, level) => {
    stub.reply({ status, body: { error: { type: 'SOMETHING', reason: 'Details from the gateway' } } });

    await chargeCard.execute(CHARGE_REQUEST);

    expect(logger.entries).toEqual([
      {
        level,
        message: 'payment gateway rejected a charge',
        context: { reference: 'LAD-7K2Q9DXM4P', status },
      },
    ]);
  });
});
