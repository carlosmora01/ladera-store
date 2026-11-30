import { describe, expect, it } from '@jest/globals';

import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { GEISHA, anOrder, setUpCheckout, type CheckoutHarness } from '../checkout.harness.js';

const REFERENCE = 'LAD-0000000001';
const VISA = { brand: 'VISA', last4: '4242' } as const;

// Una transacción PENDING con su cobro `ch-0` ya anotado y 2 bolsas de Geisha apartadas.
async function placePending(): Promise<CheckoutHarness> {
  const harness = await setUpCheckout();
  unwrap(await harness.placeOrder.execute(anOrder()));
  return harness;
}

describe('SettleTransaction', () => {
  it('APPROVED creates the delivery and keeps the reserved stock', async () => {
    const harness = await placePending();

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED', card: VISA }),
    );

    expect(view).toMatchObject({ status: 'APPROVED', card: VISA, delivery: { status: 'PREPARING' } });
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('is idempotent: a repeated status changes nothing and notifies once', async () => {
    const harness = await placePending();

    const first = unwrap(
      await harness.settleTransaction.resolve({ reference: REFERENCE, status: 'APPROVED' }),
    );
    const second = unwrap(
      await harness.settleTransaction.resolve({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect([first.changed, second.changed]).toEqual([true, false]);
    expect(second.stored.transaction.version).toBe(first.stored.transaction.version);
    expect(second.stored.delivery?.id).toBe(first.stored.delivery?.id);
    expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status: 'APPROVED' }]);
  });

  it('finds the transaction by charge id when the notice has no reference', async () => {
    const harness = await placePending();

    const view = unwrap(await harness.settleTransaction.execute({ chargeId: 'ch-0', status: 'DECLINED' }));

    expect(view).toMatchObject({ id: 'tx-1', status: 'DECLINED' });
  });

  it('falls back to the charge id when the reference is not known', async () => {
    const harness = await placePending();

    const view = unwrap(
      await harness.settleTransaction.execute({
        reference: 'LAD-ZZZZZZZZZZ',
        chargeId: 'ch-0',
        status: 'DECLINED',
      }),
    );

    expect(view.id).toBe('tx-1');
  });

  it.each(['DECLINED', 'ERROR', 'VOIDED'] as const)(
    '%s from PENDING gives the stock back',
    async (status) => {
      const harness = await placePending();

      const view = unwrap(await harness.settleTransaction.execute({ reference: REFERENCE, status }));

      expect(view).toMatchObject({ status, delivery: null });
      expect(await harness.stockOf(GEISHA)).toBe(3);
      expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status }]);
    },
  );

  it('VOIDED after APPROVED cancels the delivery and gives stock back', async () => {
    const harness = await placePending();
    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' });

    const view = unwrap(await harness.settleTransaction.execute({ reference: REFERENCE, status: 'VOIDED' }));

    expect(view).toMatchObject({ status: 'VOIDED', delivery: { status: 'CANCELLED' } });
    expect(await harness.stockOf(GEISHA)).toBe(3);
  });

  it('ignores a status the transaction cannot take and says so in the log', async () => {
    const harness = await placePending();
    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' });

    const resolution = unwrap(
      await harness.settleTransaction.resolve({ reference: REFERENCE, status: 'DECLINED' }),
    );

    expect(resolution.changed).toBe(false);
    expect(resolution.stored.transaction.status).toBe('APPROVED');
    expect(harness.logger.at('warn')).toEqual([
      expect.objectContaining({
        context: { transactionId: 'tx-1', from: 'APPROVED', to: 'DECLINED' },
      }),
    ]);
    expect(harness.notifier.events).toHaveLength(1);
  });

  it('answers TRANSACTION_NOT_FOUND when nothing matches', async () => {
    const harness = await placePending();

    for (const input of [
      { reference: 'LAD-ZZZZZZZZZZ' },
      { reference: 'not a reference' },
      { chargeId: 'ch-unknown' },
      {},
    ]) {
      const error = unwrapErr(await harness.settleTransaction.execute({ ...input, status: 'APPROVED' }));

      expect(error).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', kind: 'not_found' });
    }
  });

  it('adopts the charge id of a notice that arrives before the charge was recorded', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'unknown' });
    await harness.placeOrder.execute(anOrder());

    const resolution = unwrap(
      await harness.settleTransaction.resolve({
        reference: REFERENCE,
        chargeId: 'ch-77',
        status: 'APPROVED',
        card: VISA,
      }),
    );

    expect(resolution.stored.transaction).toMatchObject({
      chargeId: 'ch-77',
      card: VISA,
      status: 'APPROVED',
    });
    expect((await harness.transactions.findByChargeId('ch-77'))?.transaction.id).toBe('tx-1');
    expect(resolution.stored.transaction.version).toBe(3);
  });

  it('keeps the card of a notice when the transaction had the charge but not the card', async () => {
    const harness = await placePending();

    const view = unwrap(
      await harness.settleTransaction.execute({ chargeId: 'ch-0', status: 'APPROVED', card: VISA }),
    );

    expect(view.card).toEqual(VISA);
  });

  it('execute is for gateway notices: it ignores a request to close as the store, not the reason', async () => {
    const harness = await placePending();
    const caller = {
      reference: REFERENCE,
      status: 'ERROR',
      closedBy: 'store',
      reason: 'By the gateway',
    } as const;

    const view = unwrap(await harness.settleTransaction.execute(caller));

    expect(view).toMatchObject({ status: 'ERROR', reason: 'By the gateway' });
    expect((await harness.transactions.findById('tx-1'))?.transaction.closedBy).toBe('gateway');
  });

  it('execute keeps a reason only for DECLINED and ERROR', async () => {
    const harness = await placePending();

    const view = unwrap(
      await harness.settleTransaction.execute({
        reference: REFERENCE,
        status: 'APPROVED',
        reason: 'Aprobada',
      }),
    );

    expect(view).toMatchObject({ status: 'APPROVED', reason: null });
  });

  it('does not undo a settlement because the notice failed', async () => {
    const harness = await placePending();
    harness.notifier.failing = true;

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(view.status).toBe('APPROVED');
    expect(harness.logger.at('error').map((entry) => entry.message)).toEqual([
      'The settlement notice failed',
    ]);
  });
});
