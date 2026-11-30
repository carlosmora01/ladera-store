import { beforeEach, describe, expect, it } from '@jest/globals';

import { FakeGatewayApi } from '../../../../../../src/modules/payments/adapters/out/gateway/fake-gateway.api.js';
import type { GatewayCreateTransaction } from '../../../../../../src/modules/payments/application/ports/gateway-api.port.js';
import { FixedClock } from '../../../../../support/fixed.clock.js';

function aCharge(token: string, reference = 'LAD-7K2Q9DXM4P'): GatewayCreateTransaction {
  return {
    acceptance_token: 'acceptance-token-for-tests',
    accept_personal_auth: 'personal-auth-token-for-tests',
    amount_in_cents: 32_790_000,
    currency: 'COP',
    signature: 'signature-for-tests',
    customer_email: 'ana@example.test',
    reference,
    payment_method: { type: 'CARD', token, installments: 1 },
    customer_data: { full_name: 'Ana María Restrepo', phone_number: '573001234567' },
  };
}

describe('FakeGatewayApi', () => {
  let clock: FixedClock;
  let gateway: FakeGatewayApi;

  beforeEach(() => {
    clock = new FixedClock();
    gateway = new FakeGatewayApi(clock);
  });

  it('a card ending in 4242 is approved', async () => {
    const created = await gateway.createTransaction(aCharge('tok_fake_abc_4242'));

    expect(created).toEqual({
      kind: 'ok',
      value: {
        id: expect.any(String),
        reference: 'LAD-7K2Q9DXM4P',
        status: 'APPROVED',
        card: { brand: 'VISA', last4: '4242' },
      },
    });
  });

  it('a card ending in 1111 is declined', async () => {
    expect(await gateway.createTransaction(aCharge('tok_fake_abc_1111'))).toMatchObject({
      kind: 'ok',
      value: { status: 'DECLINED', card: { last4: '1111' } },
    });
  });

  it('a card ending in 0002 stays PENDING for 45 s and then is approved', async () => {
    const created = await gateway.createTransaction(aCharge('tok_fake_abc_0002'));
    if (created.kind !== 'ok') throw new Error('the fake gateway refused the charge');
    expect(created.value.status).toBe('PENDING');

    clock.advance(44_999);
    expect(await gateway.getTransaction(created.value.id)).toMatchObject({
      kind: 'ok',
      value: { status: 'PENDING' },
    });
    clock.advance(1);
    expect(await gateway.getTransaction(created.value.id)).toMatchObject({
      kind: 'ok',
      value: { status: 'APPROVED' },
    });
    expect(await gateway.findByReference('LAD-7K2Q9DXM4P')).toMatchObject({
      kind: 'ok',
      value: { status: 'APPROVED' },
    });
  });

  it('any other card ends in ERROR', async () => {
    expect(await gateway.createTransaction(aCharge('tok_fake_abc_9999'))).toMatchObject({
      kind: 'ok',
      value: { status: 'ERROR' },
    });
    expect(await gateway.createTransaction(aCharge('not-a-fake-token', 'LAD-1111111111'))).toEqual({
      kind: 'ok',
      value: { id: expect.any(String), reference: 'LAD-1111111111', status: 'ERROR' },
    });
  });

  it('finds a charge by its reference, or answers null', async () => {
    const created = await gateway.createTransaction(aCharge('tok_fake_abc_4242'));

    expect(await gateway.findByReference('LAD-7K2Q9DXM4P')).toEqual(created);
    expect(await gateway.findByReference('LAD-0000000000')).toEqual({ kind: 'ok', value: null });
  });

  it('refuses a reference that was already used, like the gateway', async () => {
    await gateway.createTransaction(aCharge('tok_fake_abc_4242'));

    expect(await gateway.createTransaction(aCharge('tok_fake_abc_4242'))).toEqual({
      kind: 'rejected',
      status: 422,
      reason: 'The reference was already used.',
    });
  });

  it('answers 404 for a charge it never created', async () => {
    expect(await gateway.getTransaction('nope')).toEqual({
      kind: 'rejected',
      status: 404,
      reason: 'Not found.',
    });
  });

  it('gives every charge its own id', async () => {
    const first = await gateway.createTransaction(aCharge('tok_fake_abc_4242', 'LAD-AAAAAAAAAA'));
    const second = await gateway.createTransaction(aCharge('tok_fake_abc_4242', 'LAD-BBBBBBBBBB'));

    expect(first.kind === 'ok' && second.kind === 'ok' && first.value.id !== second.value.id).toBe(true);
  });
});
