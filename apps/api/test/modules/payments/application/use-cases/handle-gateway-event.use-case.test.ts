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
  overrides: { event?: string; environment?: string; status?: string; checksum?: string | null } = {},
) {
  const transaction = {
    id: 'charge-1',
    reference: REFERENCE,
    status: overrides.status ?? 'APPROVED',
    amount_in_cents: 32_790_000,
    customer_email: 'ana@example.test',
    payment_method: { type: 'CARD', extra: { brand: 'VISA', last_four: '4242' } },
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

// Hace de checkout: resolver es idempotente y una referencia desconocida responde found: false.
class IdempotentPaymentResults implements PaymentResults {
  readonly calls: SettleInput[] = [];
  readonly changes: SettleInput[] = [];
  private readonly statuses = new Map<string, string>();

  settle(input: SettleInput): Promise<{ found: boolean }> {
    this.calls.push(input);
    if (input.reference !== REFERENCE) return Promise.resolve({ found: false });
    if (this.statuses.get(input.reference) !== input.status) {
      this.statuses.set(input.reference, input.status);
      this.changes.push(input);
    }
    return Promise.resolve({ found: true });
  }
}

describe('HandleGatewayEvent', () => {
  let results: IdempotentPaymentResults;
  let logger: MemoryLogger;
  let handle: HandleGatewayEvent;

  beforeEach(() => {
    results = new IdempotentPaymentResults();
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

  it('a replayed event settles once', async () => {
    const event = anEvent();

    expect(await handle.execute({ body: event })).toEqual({ ok: true, value: { handled: true } });
    expect(await handle.execute({ body: event })).toEqual({ ok: true, value: { handled: true } });

    expect(results.calls).toHaveLength(2);
    expect(results.changes).toHaveLength(1);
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
});
