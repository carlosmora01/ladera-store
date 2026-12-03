import { createHash } from 'node:crypto';

import { beforeEach, describe, expect, it } from '@jest/globals';

import { paymentGatewayOver } from '../../src/composition/checkout-payments.bridge.js';
import { buildContainer } from '../../src/composition/container.js';
import type { Container } from '../../src/composition/container.types.js';
import { FAKE_GATEWAY_SECRETS } from '../../src/shared/infrastructure/config/app-config.constants.js';
import { loadAppConfig } from '../../src/shared/infrastructure/config/load-app-config.js';
import { anOrder, GEISHA } from '../modules/checkout/application/checkout.harness.js';
import { FixedClock } from '../support/fixed.clock.js';
import { MemoryLogger } from '../support/memory.logger.js';
import { ScriptedPaymentGateway } from '../support/scripted-payment-gateway.js';

const PROPERTIES = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];

// Un aviso como lo firmaría la pasarela falsa con su secreto de eventos (los de la configuración local).
function signedEvent(transaction: {
  id: string;
  reference: string;
  status: string;
  amount_in_cents: number;
  status_message?: string;
}) {
  const timestamp = 1_764_600_000;
  const payload = `${transaction.id}${transaction.status}${String(transaction.amount_in_cents)}${String(timestamp)}`;
  const checksum = createHash('sha256')
    .update(payload + FAKE_GATEWAY_SECRETS.eventsSecret)
    .digest('hex');
  return {
    event: 'transaction.updated',
    data: { transaction },
    environment: 'test',
    signature: { properties: PROPERTIES, checksum },
    timestamp,
  };
}

const withCard = (cardToken: string) => anOrder({ payment: { ...anOrder().payment, cardToken } });

describe('payments wired into checkout (memory mode, fake gateway)', () => {
  let clock: FixedClock;
  let logger: MemoryLogger;
  let container: Container;

  const stockOfGeisha = async (): Promise<number | undefined> => {
    const result = await container.catalog.getProduct.execute({ productId: GEISHA });
    return result.ok ? result.value.stock : undefined;
  };

  // Por omisión, 2 Geisha; `oneSidra` pide otro café para no agotar el stock.
  const placePending = async (oneSidra = false) => {
    const order = withCard('tok_fake_slow_0002');
    const placed = await container.checkout.placeOrder.execute(
      oneSidra
        ? {
            ...order,
            items: [{ productId: 'sidra-antioquia', quantity: 1 }],
            expectedTotalInCents: 8_400_000 + 1_596_000 + 1_190_000,
          }
        : order,
    );
    if (!placed.ok) throw new Error(`the order was not placed: ${placed.error.code}`);
    const { id, reference, status, total } = placed.value.transaction;
    const charge = await container.payments.findChargeByReference.execute(reference);
    if (charge.kind !== 'found') throw new Error('the fake gateway does not know the charge');
    return { id, reference, status, amountInCents: total.amountInCents, chargeId: charge.chargeId };
  };

  beforeEach(async () => {
    clock = new FixedClock();
    logger = new MemoryLogger();
    container = await buildContainer(loadAppConfig({}), { logger, clock });
  });

  it('charges a 4242 card on the fake gateway, which approves it on the spot', async () => {
    const placed = await container.checkout.placeOrder.execute(withCard('tok_fake_ok_4242'));

    expect(placed).toMatchObject({
      ok: true,
      value: {
        transaction: {
          status: 'APPROVED',
          card: { brand: 'VISA', last4: '4242' },
          delivery: { status: 'PREPARING' },
        },
      },
    });
  });

  it('a 1111 card ends DECLINED and the stock comes back', async () => {
    const placed = await container.checkout.placeOrder.execute(withCard('tok_fake_no_1111'));

    expect(placed).toMatchObject({
      ok: true,
      value: { transaction: { status: 'DECLINED', delivery: null } },
    });
    expect(await stockOfGeisha()).toBe(3);
  });

  it('a 0002 card stays PENDING and reading it after 45 s fetches the approval', async () => {
    const { id, status } = await placePending();
    expect(status).toBe('PENDING');

    clock.advance(45_000);

    expect(await container.checkout.getTransaction.execute({ transactionId: id })).toMatchObject({
      ok: true,
      value: { status: 'APPROVED', delivery: { status: 'PREPARING' } },
    });
  });

  it('a replayed event settles once', async () => {
    const pending = await placePending();
    const event = signedEvent({
      id: pending.chargeId,
      reference: pending.reference,
      status: 'APPROVED',
      amount_in_cents: pending.amountInCents,
    });

    expect(await container.payments.handleGatewayEvent.execute({ body: event })).toEqual({
      ok: true,
      value: { handled: true },
    });
    expect(await container.payments.handleGatewayEvent.execute({ body: event })).toEqual({
      ok: true,
      value: { handled: true },
    });

    const read = await container.checkout.getTransaction.execute({ transactionId: pending.id });
    expect(read).toMatchObject({
      ok: true,
      value: { status: 'APPROVED', delivery: { status: 'PREPARING' } },
    });
    expect(logger.entries.filter((entry) => entry.message === 'Transaction settled')).toHaveLength(1);
    expect(await stockOfGeisha()).toBe(1);
  });

  it('keeps the reason the gateway gives for a DECLINED', async () => {
    const pending = await placePending();
    const event = signedEvent({
      id: pending.chargeId,
      reference: pending.reference,
      status: 'DECLINED',
      amount_in_cents: pending.amountInCents,
      status_message: 'Fondos insuficientes',
    });

    await container.payments.handleGatewayEvent.execute({ body: event });

    const owner = await container.checkout.lookUpTransaction.execute({
      reference: pending.reference,
      email: anOrder().customer.email,
    });
    expect(owner).toMatchObject({ ok: true, value: { status: 'DECLINED', reason: 'Fondos insuficientes' } });
  });

  it('a later VOIDED event wins over the approval and gives the stock back', async () => {
    const pending = await placePending();
    const transaction = {
      id: pending.chargeId,
      reference: pending.reference,
      amount_in_cents: pending.amountInCents,
    };
    await container.payments.handleGatewayEvent.execute({
      body: signedEvent({ ...transaction, status: 'APPROVED' }),
    });

    await container.payments.handleGatewayEvent.execute({
      body: signedEvent({ ...transaction, status: 'VOIDED' }),
    });

    expect(await container.checkout.getTransaction.execute({ transactionId: pending.id })).toMatchObject({
      ok: true,
      value: { status: 'VOIDED', delivery: { status: 'CANCELLED' } },
    });
    expect(await stockOfGeisha()).toBe(3);
  });

  it('an event for a transaction checkout does not know is acknowledged and settles nothing', async () => {
    const event = signedEvent({
      id: 'fake-99',
      reference: 'LAD-0000000000',
      status: 'APPROVED',
      amount_in_cents: 1,
    });

    expect(await container.payments.handleGatewayEvent.execute({ body: event })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(logger.at('warn').map((entry) => entry.message)).toContain(
      'gateway event for an unknown transaction',
    );
  });

  it('a validly signed event whose unsigned reference points at another order does not settle that order', async () => {
    const victim = await placePending();
    const other = await placePending(true);
    // Firmado de verdad para el cobro de `other`; la referencia, que no va firmada, es la de `victim`.
    const event = signedEvent({
      id: other.chargeId,
      reference: victim.reference,
      status: 'APPROVED',
      amount_in_cents: other.amountInCents,
    });

    expect(await container.payments.handleGatewayEvent.execute({ body: event })).toEqual({
      ok: true,
      value: { handled: true },
    });

    const statusOf = async (transactionId: string) => {
      const read = await container.checkout.getTransaction.execute({ transactionId });
      return read.ok ? read.value.status : undefined;
    };
    expect(await statusOf(victim.id)).toBe('PENDING');
    expect(await statusOf(other.id)).toBe('APPROVED');
  });

  it('a transaction without a recorded charge is left to the sweep, not settled by an unsigned reference', async () => {
    const unanswered = new ScriptedPaymentGateway();
    unanswered.onCharge = () => ({ kind: 'unknown' });
    const noCharge = await buildContainer(loadAppConfig({}), { logger, clock, paymentGateway: unanswered });
    const placed = await noCharge.checkout.placeOrder.execute(anOrder());
    if (!placed.ok) throw new Error('the order was not placed');
    const { id, reference, total } = placed.value.transaction;
    const event = signedEvent({
      id: 'fake-77',
      reference,
      status: 'APPROVED',
      amount_in_cents: total.amountInCents,
    });

    expect(await noCharge.payments.handleGatewayEvent.execute({ body: event })).toEqual({
      ok: true,
      value: { handled: false },
    });
    expect(await noCharge.checkout.getTransaction.execute({ transactionId: id })).toMatchObject({
      ok: true,
      value: { status: 'PENDING' },
    });
  });

  it('checkout looks charges up by reference through payments', async () => {
    const { reference, chargeId } = await placePending();

    expect(await paymentGatewayOver(container.payments).findByReference(reference)).toMatchObject({
      kind: 'found',
      chargeId,
      status: 'PENDING',
    });
  });
});
