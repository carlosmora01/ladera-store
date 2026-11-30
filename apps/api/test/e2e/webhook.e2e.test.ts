import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { FAKE_GATEWAY_SECRETS } from '../../src/shared/infrastructure/config/app-config.constants.js';
import { ownerTransactionViewSchema } from '../../src/modules/checkout/adapters/in/http/transaction.dto.js';
import {
  anOrderBody,
  checksumOf,
  pay,
  post,
  sendEvent,
  signedEvent,
  startApi,
  stockOfGeisha,
  type Api,
} from './e2e.harness.js';

describe('the payment gateway webhook', () => {
  let api: Api;
  let reference: string;
  let chargeId: string;

  const lookup = async () =>
    ownerTransactionViewSchema.parse(
      (await post(api, '/api/v1/transactions/lookup', { reference, email: 'ana@example.com' })).json(),
    );

  // Un pedido con la tarjeta lenta: queda PENDING y la pasarela avisa después.
  beforeEach(async () => {
    api = await startApi();
    const paid = ownerTransactionViewSchema.parse((await pay(api, anOrderBody({}, '0002'))).json());
    expect(paid.status).toBe('PENDING');
    reference = paid.reference;
    const found = await api.container.payments.findChargeByReference.execute(reference);
    if (found.kind !== 'found') throw new Error('The fake gateway should know the charge.');
    chargeId = found.chargeId;
  });

  afterEach(async () => {
    await api.app.close();
  });

  it('buys with a slow card: pay, the signed webhook approves, lookup shows the delivery', async () => {
    const response = await sendEvent(api, signedEvent({ chargeId, reference, status: 'APPROVED' }));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: true });
    expect(await lookup()).toMatchObject({
      status: 'APPROVED',
      card: { brand: 'VISA', last4: '0002' },
      delivery: { status: 'PREPARING' },
    });
  });

  it('a signed DECLINED gives the stock back', async () => {
    await sendEvent(api, signedEvent({ chargeId, reference, status: 'DECLINED' }));

    expect((await lookup()).status).toBe('DECLINED');
    expect(await stockOfGeisha(api)).toBe(3);
  });

  it('the checksum can come in the X-Event-Checksum header, in capitals', async () => {
    const body = signedEvent({ chargeId, reference, status: 'APPROVED', withoutChecksum: true });
    const checksum = checksumOf(chargeId, 'APPROVED', 1_700_000_000, FAKE_GATEWAY_SECRETS.eventsSecret);

    const response = await sendEvent(api, body, { 'x-event-checksum': checksum.toUpperCase() });

    expect(response.statusCode).toBe(200);
    expect((await lookup()).status).toBe('APPROVED');
  });

  it('webhook with an invalid signature answers 401 and settles nothing', async () => {
    const forged = signedEvent({ chargeId, reference, status: 'APPROVED', secret: 'not-the-secret' });

    const response = await sendEvent(api, forged);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      error: { code: 'INVALID_SIGNATURE', requestId: expect.any(String) },
    });
    expect((await lookup()).status).toBe('PENDING');
    expect(api.logger.at('warn').map((entry) => entry.message)).toContain(
      'gateway event with an invalid signature',
    );
  });

  it('a status that was changed after signing answers 401', async () => {
    const body = signedEvent({ chargeId, reference, status: 'DECLINED' }) as {
      data: { transaction: { status: string } };
    };
    body.data.transaction.status = 'APPROVED';

    expect((await sendEvent(api, body)).statusCode).toBe(401);
    expect((await lookup()).status).toBe('PENDING');
  });

  it('a replayed event settles once', async () => {
    const event = signedEvent({ chargeId, reference, status: 'APPROVED' });

    const first = await sendEvent(api, event);
    const settled = await lookup();
    const second = await sendEvent(api, event);

    expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
    expect(await lookup()).toEqual(settled);
    expect(await stockOfGeisha(api)).toBe(1);
  });

  it('an event for an unknown reference answers 200 and is not handled', async () => {
    const response = await sendEvent(
      api,
      signedEvent({ chargeId: 'fake-unknown', reference: 'LAD-ZZZZZZZZZZ', status: 'APPROVED' }),
    );

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: true });
    expect(api.logger.at('warn').map((entry) => entry.message)).toContain(
      'gateway event for an unknown transaction',
    );
    expect((await lookup()).status).toBe('PENDING');
  });

  it('an event from another environment is ignored', async () => {
    const response = await sendEvent(
      api,
      signedEvent({ chargeId, reference, status: 'APPROVED', environment: 'prod' }),
    );

    expect(response.statusCode).toBe(200);
    expect((await lookup()).status).toBe('PENDING');
  });

  it('an unrelated event type answers 200 and nothing else', async () => {
    const response = await sendEvent(
      api,
      signedEvent({ chargeId, reference, status: 'APPROVED', event: 'nequi_token.updated' }),
    );

    expect(response.statusCode).toBe(200);
    expect((await lookup()).status).toBe('PENDING');
  });

  it('an event that is not valid answers 400 INVALID_EVENT, and one that is not JSON answers MALFORMED_JSON', async () => {
    const invalid = await sendEvent(api, { event: 'transaction.updated' });
    const malformed = await api.app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/payment-gateway',
      headers: { 'content-type': 'application/json' },
      payload: '{"event": ',
    });

    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: { code: 'INVALID_EVENT' } });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ error: { code: 'MALFORMED_JSON' } });
  });
});
