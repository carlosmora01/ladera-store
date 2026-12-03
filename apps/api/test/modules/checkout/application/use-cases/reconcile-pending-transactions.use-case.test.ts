import { describe, expect, it } from '@jest/globals';

import {
  RECONCILE_AFTER_MS,
  RECONCILE_RECHECK_MS,
  UNCHARGED_CLOSE_AFTER_MS,
  UNCHARGED_LOOKUP_AFTER_MS,
} from '../../../../../src/modules/checkout/domain/checkout.constants.js';
import { unwrap } from '../../domain/checkout.fixtures.js';
import { GEISHA, PINK_BOURBON, anOrder, setUpCheckout, type CheckoutHarness } from '../checkout.harness.js';

const MINUTE_MS = 60_000;
const VISA = { brand: 'VISA', last4: '4242' } as const;
const ONE_PINK = {
  items: [{ productId: PINK_BOURBON, quantity: 1 }],
  expectedTotalInCents: 6_800_000 + 1_292_000 + 1_190_000,
};

const sweep = async (harness: CheckoutHarness, limit = 10) =>
  unwrap(await harness.reconcilePendingTransactions.execute({ limit }));

const statusOf = async (harness: CheckoutHarness, id: string) =>
  (await harness.transactions.findById(id))?.transaction.status;

// Una pendiente con el cobro anotado (`ch-0`) y una sin cobro: la pasarela no respondió.
async function placeWithoutCharge(harness: CheckoutHarness, order = anOrder()) {
  harness.gateway.onCharge = () => ({ kind: 'unknown' });
  return unwrap(await harness.placeOrder.execute(order));
}

describe('ReconcilePendingTransactions', () => {
  it('settles a charged transaction the gateway already resolved', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'APPROVED', card: VISA });
    harness.clock.advance(RECONCILE_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 1, closed: 0, alerts: 0 });

    expect(await statusOf(harness, 'tx-1')).toBe('APPROVED');
    expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status: 'APPROVED' }]);
  });

  it('leaves a charged transaction pending while the gateway still says PENDING or does not answer', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.clock.advance(RECONCILE_AFTER_MS + 1);

    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'PENDING' });
    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 0 });
    harness.clock.advance(RECONCILE_RECHECK_MS);
    harness.gateway.onFetch = () => ({ kind: 'unknown' });
    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 0 });

    expect(await statusOf(harness, 'tx-1')).toBe('PENDING');
  });

  it('does not take transactions younger than the sweep age', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.clock.advance(RECONCILE_AFTER_MS - 1);

    expect(await sweep(harness)).toEqual({ checked: 0, settled: 0, closed: 0, alerts: 0 });

    expect(harness.gateway.fetches).toEqual([]);
  });

  it('looks up by reference a transaction without a charge as soon as the sweep takes it', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({ kind: 'absent' });
    harness.clock.advance(RECONCILE_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 0 });

    expect(harness.gateway.lookups).toEqual(['LAD-0000000001']);
  });

  it('adopts the charge and the status of a transaction without a charge that the gateway knows', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({
      kind: 'found',
      chargeId: 'ch-77',
      status: 'APPROVED',
      card: VISA,
    });
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 1, closed: 0, alerts: 0 });

    expect(harness.gateway.lookups).toEqual(['LAD-0000000001']);
    const stored = (await harness.transactions.findByChargeId('ch-77'))?.transaction;
    expect(stored).toMatchObject({ id: 'tx-1', status: 'APPROVED', card: VISA });
  });

  it('only adopts the charge when the gateway still has it pending', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({ kind: 'found', chargeId: 'ch-77', status: 'PENDING' });
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 0 });

    expect((await harness.transactions.findByChargeId('ch-77'))?.transaction.status).toBe('PENDING');
  });

  it('keeps a transaction the gateway does not know pending until 24 hours', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({ kind: 'absent' });
    harness.clock.advance(UNCHARGED_CLOSE_AFTER_MS);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 0 });

    expect(await statusOf(harness, 'tx-1')).toBe('PENDING');
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('closes it as ERROR by the store after 24 hours and gives the stock back', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({ kind: 'absent' });
    harness.clock.advance(UNCHARGED_CLOSE_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 1, alerts: 0 });

    const stored = (await harness.transactions.findById('tx-1'))?.transaction;
    expect(stored).toMatchObject({ status: 'ERROR', closedBy: 'store' });
    expect(await harness.stockOf(GEISHA)).toBe(3);
  });

  it('a payment approved after that close wins and reserves the stock again', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.gateway.onFindByReference = () => ({ kind: 'absent' });
    harness.clock.advance(UNCHARGED_CLOSE_AFTER_MS + 1);
    await sweep(harness);

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: 'LAD-0000000001', status: 'APPROVED' }),
    );

    expect(view).toMatchObject({ status: 'APPROVED', delivery: { status: 'PREPARING' } });
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('counts an alert when the gateway cannot look a reference up', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    await placeWithoutCharge(harness, anOrder(ONE_PINK));
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS + 1);

    harness.gateway.onFindByReference = (reference) =>
      reference === 'LAD-0000000001' ? { kind: 'unsupported' } : { kind: 'unknown' };

    expect(await sweep(harness)).toEqual({ checked: 2, settled: 0, closed: 0, alerts: 2 });

    expect(harness.logger.at('warn')).toHaveLength(2);
    expect(await statusOf(harness, 'tx-1')).toBe('PENDING');
  });

  it('never takes more than the limit, oldest first', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.clock.advance(MINUTE_MS);
    await placeWithoutCharge(harness, anOrder(ONE_PINK));
    harness.clock.advance(MINUTE_MS);
    await placeWithoutCharge(harness, anOrder(ONE_PINK));
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS);
    harness.gateway.onFindByReference = () => ({ kind: 'unknown' });

    expect(await sweep(harness, 2)).toEqual({ checked: 2, settled: 0, closed: 0, alerts: 2 });

    expect(harness.gateway.lookups).toEqual(['LAD-0000000001', 'LAD-0000000002']);
  });

  it('keeps going and counts an alert when one transaction fails', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    unwrap(await harness.placeOrder.execute(anOrder(ONE_PINK)));
    harness.clock.advance(RECONCILE_AFTER_MS + 1);
    harness.gateway.onFetch = (chargeId) => {
      if (chargeId === 'ch-0') throw new Error('The gateway client crashed');
      return { kind: 'found', chargeId, status: 'DECLINED' };
    };

    expect(await sweep(harness)).toEqual({ checked: 2, settled: 1, closed: 0, alerts: 1 });

    expect(await statusOf(harness, 'tx-1')).toBe('PENDING');
    expect(await statusOf(harness, 'tx-2')).toBe('DECLINED');
    expect(harness.logger.at('error')).toEqual([
      expect.objectContaining({ context: { transactionId: 'tx-1', error: 'Error' } }),
    ]);
  });

  it('every pending transaction is visited: stuck ones do not keep a newer one from being reconciled', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    await placeWithoutCharge(harness, anOrder(ONE_PINK));
    await placeWithoutCharge(harness, anOrder(ONE_PINK));
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS + 1);
    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-new', status: 'PENDING' });
    unwrap(await harness.placeOrder.execute(anOrder(ONE_PINK)));
    harness.clock.advance(RECONCILE_AFTER_MS + 1);
    harness.gateway.onFindByReference = () => ({ kind: 'unknown' });
    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'APPROVED' });

    expect(await sweep(harness, 2)).toEqual({ checked: 2, settled: 0, closed: 0, alerts: 2 });
    expect(await statusOf(harness, 'tx-4')).toBe('PENDING');

    harness.clock.advance(MINUTE_MS);
    expect(await sweep(harness, 2)).toEqual({ checked: 2, settled: 1, closed: 0, alerts: 1 });

    expect(await statusOf(harness, 'tx-4')).toBe('APPROVED');
    expect(harness.gateway.lookups).toEqual(['LAD-0000000001', 'LAD-0000000002', 'LAD-0000000003']);
  });

  it('checks the stuck ones again once the recheck interval has passed', async () => {
    const harness = await setUpCheckout();
    await placeWithoutCharge(harness);
    harness.clock.advance(UNCHARGED_LOOKUP_AFTER_MS + 1);

    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 1 });
    harness.clock.advance(RECONCILE_RECHECK_MS - 1);
    expect(await sweep(harness)).toEqual({ checked: 0, settled: 0, closed: 0, alerts: 0 });
    harness.clock.advance(1);
    expect(await sweep(harness)).toEqual({ checked: 1, settled: 0, closed: 0, alerts: 1 });

    expect(harness.gateway.lookups).toHaveLength(2);
  });

  it('does not ask the gateway again about a charge it asked about less than the recheck interval ago', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'PENDING' });
    harness.clock.advance(RECONCILE_AFTER_MS + 1);

    await sweep(harness);
    harness.clock.advance(RECONCILE_RECHECK_MS - 1);
    await sweep(harness);
    expect(harness.gateway.fetches).toEqual(['ch-0']);

    harness.clock.advance(1);
    await sweep(harness);
    expect(harness.gateway.fetches).toEqual(['ch-0', 'ch-0']);
  });

  it('logs a charged transaction whose charge the gateway does not return, with ids and outcome only', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.gateway.onFetch = () => ({ kind: 'absent' });
    harness.clock.advance(RECONCILE_AFTER_MS + 1);

    await sweep(harness);

    expect(harness.logger.at('warn')).toEqual([
      expect.objectContaining({
        message: 'The gateway did not return the charge',
        context: { transactionId: 'tx-1', outcome: 'absent' },
      }),
    ]);
  });

  it('an empty round does nothing', async () => {
    const harness = await setUpCheckout();

    expect(await sweep(harness)).toEqual({ checked: 0, settled: 0, closed: 0, alerts: 0 });
  });
});
