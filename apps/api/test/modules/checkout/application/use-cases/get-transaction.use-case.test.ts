import { describe, expect, it } from '@jest/globals';

import { PENDING_SYNC_INTERVAL_MS } from '../../../../../src/modules/checkout/domain/checkout.constants.js';
import { unwrap, unwrapErr } from '../../domain/checkout.fixtures.js';
import { PINK_BOURBON, anOrder, setUpCheckout } from '../checkout.harness.js';

const VISA = { brand: 'VISA', last4: '4242' } as const;

describe('GetTransaction', () => {
  it('shows the email masked and, once approved, a delivery with only city, status and window', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-1', status: 'APPROVED', card: VISA });
    unwrap(await harness.placeOrder.execute(anOrder()));

    const view = unwrap(await harness.getTransaction.execute({ transactionId: 'tx-1' }));

    expect(view).toMatchObject({
      id: 'tx-1',
      reference: 'LAD-0000000001',
      status: 'APPROVED',
      email: 'a***@example.com',
      card: VISA,
      delivery: {
        status: 'PREPARING',
        city: 'Bogotá',
        estimatedFrom: '2026-12-03T15:00:00.000Z',
        estimatedTo: '2026-12-07T15:00:00.000Z',
      },
    });
    const serialized = JSON.stringify(view);
    for (const personal of ['Carrera 7', 'Torre B', '3001234567', 'Ana María', 'ana@example.com']) {
      expect(serialized).not.toContain(personal);
    }
  });

  it('answers TRANSACTION_NOT_FOUND for an id that does not exist', async () => {
    const { getTransaction } = await setUpCheckout();

    const error = unwrapErr(await getTransaction.execute({ transactionId: 'missing' }));

    expect(error).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', kind: 'not_found' });
  });

  it('asks the gateway at most once per interval while the transaction is pending', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));

    await harness.getTransaction.execute({ transactionId: 'tx-1' });
    await harness.getTransaction.execute({ transactionId: 'tx-1' });
    expect(harness.gateway.fetches).toEqual(['ch-0']);

    harness.clock.advance(PENDING_SYNC_INTERVAL_MS);
    await harness.getTransaction.execute({ transactionId: 'tx-1' });
    expect(harness.gateway.fetches).toEqual(['ch-0', 'ch-0']);
  });

  it('settles the transaction when the gateway already has a final status', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));
    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'APPROVED', card: VISA });

    const view = unwrap(await harness.getTransaction.execute({ transactionId: 'tx-1' }));

    expect(view).toMatchObject({ status: 'APPROVED', card: VISA, delivery: { status: 'PREPARING' } });
    expect(harness.notifier.events).toEqual([{ transactionId: 'tx-1', status: 'APPROVED' }]);
  });

  it('keeps showing it as pending when the gateway still says PENDING or does not answer', async () => {
    const harness = await setUpCheckout();
    unwrap(await harness.placeOrder.execute(anOrder()));

    harness.gateway.onFetch = (chargeId) => ({ kind: 'found', chargeId, status: 'PENDING' });
    expect(unwrap(await harness.getTransaction.execute({ transactionId: 'tx-1' })).status).toBe('PENDING');

    harness.clock.advance(PENDING_SYNC_INTERVAL_MS);
    harness.gateway.onFetch = () => ({ kind: 'unknown' });
    expect(unwrap(await harness.getTransaction.execute({ transactionId: 'tx-1' })).status).toBe('PENDING');
  });

  it('does not ask the gateway about a transaction without a charge or one that is not pending', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => ({ kind: 'unknown' });
    unwrap(await harness.placeOrder.execute(anOrder()));
    await harness.getTransaction.execute({ transactionId: 'tx-1' });

    harness.gateway.onCharge = () => ({ kind: 'accepted', chargeId: 'ch-2', status: 'DECLINED' });
    unwrap(
      await harness.placeOrder.execute(
        anOrder({
          items: [{ productId: PINK_BOURBON, quantity: 1 }],
          expectedTotalInCents: 6_800_000 + 1_292_000 + 1_190_000,
        }),
      ),
    );
    await harness.getTransaction.execute({ transactionId: 'tx-2' });

    expect(harness.gateway.fetches).toEqual([]);
  });
});
