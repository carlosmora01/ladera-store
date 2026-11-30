import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it } from '@jest/globals';

import { EnvGatewaySecrets } from '../../../../../src/modules/payments/adapters/out/secrets/env-gateway.secrets.js';
import type {
  PaymentResults,
  SettleInput,
} from '../../../../../src/modules/payments/application/ports/payment-results.port.js';
import { HandleGatewayEvent } from '../../../../../src/modules/payments/application/use-cases/handle-gateway-event.use-case.js';
import { NodeHasher } from '../../../../../src/shared/adapters/out/node.hasher.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';
import { TEST_SECRETS } from '../../payments.fixtures.js';

const REFERENCE = 'LAD-7K2Q9DXM4P';
const PROPERTIES = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];

// Como lo firma la pasarela: los valores de las propiedades, el timestamp y el secreto de eventos.
function checksumOf(
  transaction: { id: string; status: string; amount_in_cents: number },
  timestamp: number,
): string {
  const payload = `${transaction.id}${transaction.status}${String(transaction.amount_in_cents)}${String(timestamp)}`;
  return createHash('sha256')
    .update(payload + TEST_SECRETS.eventsSecret)
    .digest('hex')
    .toUpperCase();
}

function anEvent(
  overrides: {
    event?: string;
    environment?: string;
    status?: string;
    statusMessage?: string;
    checksum?: string | null;
  } = {},
) {
  const transaction = {
    id: 'charge-1',
    reference: REFERENCE,
    status: overrides.status ?? 'APPROVED',
    amount_in_cents: 32_790_000,
    customer_email: 'ana@example.test',
    payment_method: { type: 'CARD', extra: { brand: 'VISA', last_four: '4242' } },
    status_message: overrides.statusMessage ?? null,
  };
  const timestamp = 1_764_600_000;
  const checksum = overrides.checksum === undefined ? checksumOf(transaction, timestamp) : overrides.checksum;
  return {
    event: overrides.event ?? 'transaction.updated',
    data: { transaction },
    environment: overrides.environment ?? 'test',
    signature: { properties: PROPERTIES, ...(checksum === null ? {} : { checksum }) },
    timestamp,
    sent_at: '2026-12-01T15:00:00.000Z',
  };
}

// Hace de checkout: guarda cada llamada; solo conoce el cobro charge-1 y su referencia.
// La repetición contra el SettleTransaction real se prueba en la composición.
class RecordingPaymentResults implements PaymentResults {
  readonly calls: SettleInput[] = [];

  settle(input: SettleInput): Promise<{ found: boolean }> {
    this.calls.push(input);
    return Promise.resolve({ found: input.chargeId === 'charge-1' || input.reference === REFERENCE });
  }
}

describe('HandleGatewayEvent', () => {
  let results: RecordingPaymentResults;
  let logger: MemoryLogger;
  let handle: HandleGatewayEvent;

  beforeEach(() => {
    results = new RecordingPaymentResults();
    logger = new MemoryLogger();
    handle = new HandleGatewayEvent({
      results,
      secrets: new EnvGatewaySecrets(TEST_SECRETS),
      hasher: new NodeHasher(),
      environment: 'test',
      logger,
    });
  });

  it('valid signature settles once', async () => {
    expect(await handle.execute({ body: anEvent() })).toEqual({ ok: true, value: { handled: true } });

    expect(results.calls).toEqual([
      { chargeId: 'charge-1', status: 'APPROVED', card: { brand: 'VISA', last4: '4242' } },
    ]);
  });

  it('settles by the signed charge id and leaves out a reference the event does not sign', async () => {
    await handle.execute({ body: anEvent() });

    expect(results.calls[0]).not.toHaveProperty('reference');
  });

  it('passes the reference to settle when the event signs it too', async () => {
    const signed = anEvent();
    const properties = [...PROPERTIES, 'transaction.reference'];
    const { id, status, amount_in_cents, reference } = signed.data.transaction;
    const payload = `${id}${status}${String(amount_in_cents)}${reference}${String(signed.timestamp)}`;
    const checksum = createHash('sha256')
      .update(payload + TEST_SECRETS.eventsSecret)
      .digest('hex');

    expect(await handle.execute({ body: { ...signed, signature: { properties, checksum } } })).toEqual({
      ok: true,
      value: { handled: true },
    });
    expect(results.calls).toEqual([
      {
        reference: REFERENCE,
        chargeId: 'charge-1',
        status: 'APPROVED',
        card: { brand: 'VISA', last4: '4242' },
      },
    ]);
  });

  it('invalid signature is INVALID_SIGNATURE and settles nothing', async () => {
    const result = await handle.execute({ body: anEvent({ checksum: 'F'.repeat(64) }) });

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SIGNATURE', kind: 'unauthorized' } });
    expect(results.calls).toEqual([]);
    expect(logger.entries).toEqual([{ level: 'warn', message: 'gateway event with an invalid signature' }]);
  });

  it('an event without any checksum is INVALID_SIGNATURE', async () => {
    expect(await handle.execute({ body: anEvent({ checksum: null }) })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SIGNATURE' },
    });
  });

  it('the header checksum is accepted too', async () => {
    const valid = anEvent().signature.checksum;

    const result = await handle.execute({ body: anEvent({ checksum: null }), headerChecksum: valid });

    expect(result).toEqual({ ok: true, value: { handled: true } });
    expect(results.calls).toHaveLength(1);
  });

  it('other event types are acknowledged and ignored', async () => {
    expect(await handle.execute({ body: anEvent({ event: 'nequi_token.updated' }) })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(results.calls).toEqual([]);
  });

  it('another environment is ignored', async () => {
    expect(await handle.execute({ body: anEvent({ environment: 'prod' }) })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(results.calls).toEqual([]);
    expect(logger.at('warn')).toEqual([
      {
        level: 'warn',
        message: 'gateway event from another environment ignored',
        context: { environment: 'prod' },
      },
    ]);
  });

  it('carries the gateway status message as the reason of a DECLINED or an ERROR', async () => {
    await handle.execute({ body: anEvent({ status: 'DECLINED', statusMessage: 'Fondos insuficientes' }) });
    await handle.execute({ body: anEvent({ status: 'ERROR', statusMessage: 'Tarjeta vencida' }) });
    await handle.execute({ body: anEvent({ status: 'APPROVED', statusMessage: 'Aprobada' }) });

    expect(results.calls.map(({ status, reason }) => ({ status, reason }))).toEqual([
      { status: 'DECLINED', reason: 'Fondos insuficientes' },
      { status: 'ERROR', reason: 'Tarjeta vencida' },
      { status: 'APPROVED', reason: undefined },
    ]);
    expect(results.calls[2]).not.toHaveProperty('reason');
  });

  it('a pending status is acknowledged and ignored', async () => {
    expect(await handle.execute({ body: anEvent({ status: 'PENDING' }) })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(results.calls).toEqual([]);
  });

  it('a status the gateway did not document is acknowledged, ignored and warned about', async () => {
    expect(await handle.execute({ body: anEvent({ status: 'REFUNDED' }) })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(results.calls).toEqual([]);
    expect(logger.at('warn').map((entry) => entry.message)).toEqual(['gateway event with an unknown status']);
  });

  it('a transaction that checkout does not know is acknowledged with a warning', async () => {
    const transaction = {
      id: 'charge-9',
      status: 'APPROVED',
      amount_in_cents: 1,
      reference: 'LAD-0000000000',
    };
    const body = {
      ...anEvent(),
      data: { transaction },
      signature: { properties: PROPERTIES, checksum: checksumOf(transaction, 1_764_600_000) },
    };

    expect(await handle.execute({ body })).toEqual({ ok: true, value: { handled: false } });
    expect(logger.at('warn')).toEqual([
      {
        level: 'warn',
        message: 'gateway event for an unknown transaction',
        context: { reference: 'LAD-0000000000', chargeId: 'charge-9' },
      },
    ]);
  });

  it('a body without the shape of an event is INVALID_EVENT', async () => {
    expect(await handle.execute({ body: { hello: 'world' } })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_EVENT', kind: 'validation' },
    });
  });

  it('a signed property that is missing is INVALID_EVENT', async () => {
    const body = { ...anEvent(), signature: { properties: ['transaction.nope'], checksum: 'x' } };

    expect(await handle.execute({ body })).toMatchObject({ ok: false, error: { code: 'INVALID_EVENT' } });
  });

  it('never logs the body, an email or the checksum', async () => {
    await handle.execute({ body: anEvent({ checksum: 'F'.repeat(64) }) });
    await handle.execute({ body: anEvent({ status: 'REFUNDED' }) });

    const logged = JSON.stringify(logger.entries);
    expect(logged).not.toContain('ana@example.test');
    expect(logged).not.toContain('FFFF');
  });

  it('a reshaped event that does not sign the transaction id and status is INVALID_SIGNATURE', async () => {
    const signed = anEvent();
    const { id, status, amount_in_cents } = signed.data.transaction;
    // Los mismos valores firmados en otra ruta: el checksum sigue valiendo y la transacción quedaría libre.
    const reshaped = {
      ...signed,
      data: {
        copy: { id, status, amount_in_cents },
        transaction: { id: 'charge-9', reference: 'LAD-0000000000', status: 'APPROVED' },
      },
      signature: {
        properties: ['copy.id', 'copy.status', 'copy.amount_in_cents'],
        checksum: signed.signature.checksum,
      },
    };

    expect(await handle.execute({ body: reshaped })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SIGNATURE', kind: 'unauthorized' },
    });
    expect(results.calls).toEqual([]);
  });

  it('other event types signed with their own properties are acknowledged', async () => {
    const timestamp = 1_764_600_000;
    const checksum = createHash('sha256')
      .update(`nt-1APPROVED${String(timestamp)}${TEST_SECRETS.eventsSecret}`)
      .digest('hex');
    const body = {
      event: 'nequi_token.updated',
      data: { nequi_token: { id: 'nt-1', status: 'APPROVED' } },
      environment: 'test',
      signature: { properties: ['nequi_token.id', 'nequi_token.status'], checksum },
      timestamp,
    };

    expect(await handle.execute({ body })).toEqual({ ok: true, value: { handled: false } });
  });

  it('rejects when settling throws, so the webhook answers 500 and the gateway retries', async () => {
    const failing = new HandleGatewayEvent({
      results: { settle: () => Promise.reject(new Error('DynamoDB is unavailable')) },
      secrets: new EnvGatewaySecrets(TEST_SECRETS),
      hasher: new NodeHasher(),
      environment: 'test',
      logger,
    });

    await expect(Promise.resolve(failing.execute({ body: anEvent() }))).rejects.toThrow(
      'DynamoDB is unavailable',
    );
  });
});
