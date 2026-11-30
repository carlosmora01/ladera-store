import { describe, expect, it } from '@jest/globals';

import type { TransactionRepository } from '../../../../../src/modules/checkout/application/ports/transaction-repository.port.js';
import { unwrap } from '../../domain/checkout.fixtures.js';
import { GEISHA, anOrder, setUpCheckout } from '../checkout.harness.js';

/** El mensaje con que se rechazó, o `placed` si no se rechazó. */
const rejection = (pending: PromiseLike<unknown>): Promise<string> =>
  Promise.resolve(pending).then(
    () => 'placed',
    (error: unknown) => (error instanceof Error ? error.message : 'unknown'),
  );

describe('PlaceOrder when something fails after the placement', () => {
  it('a gateway that throws leaves the order PENDING with its stock, and a replay does not charge again', async () => {
    const harness = await setUpCheckout();
    harness.gateway.onCharge = () => {
      throw new Error('The gateway client crashed');
    };
    const order = anOrder();

    expect(await rejection(harness.placeOrder.execute(order))).toBe('The gateway client crashed');

    const stored = await harness.transactions.findById('tx-1');
    expect(stored?.transaction).toMatchObject({ status: 'PENDING', chargeId: null, stockReserved: true });
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect(harness.gateway.charges).toHaveLength(1);

    const replay = unwrap(await harness.placeOrder.execute(order));

    expect(replay).toMatchObject({ replayed: true, transaction: { id: 'tx-1', status: 'PENDING' } });
    expect(harness.gateway.charges).toHaveLength(1);
  });

  it('a failure while recording the charge leaves the order PENDING with its stock, and a replay does not charge again', async () => {
    const harness = await setUpCheckout({
      decorateTransactions: (real) =>
        Object.assign(Object.create(real) as TransactionRepository, {
          stageChargeRecorded: () => {
            throw new Error('The write after the charge failed');
          },
        }),
    });
    const order = anOrder();

    expect(await rejection(harness.placeOrder.execute(order))).toBe('The write after the charge failed');

    expect((await harness.transactions.findById('tx-1'))?.transaction).toMatchObject({
      status: 'PENDING',
      chargeId: null,
    });
    expect(await harness.stockOf(GEISHA)).toBe(1);

    const replay = unwrap(await harness.placeOrder.execute(order));

    expect(replay.replayed).toBe(true);
    expect(harness.gateway.charges).toHaveLength(1);
  });
});
