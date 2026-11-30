import { describe, expect, it } from '@jest/globals';

import type {
  StoredTransaction,
  TransactionRepository,
} from '../../../../../src/modules/checkout/application/ports/transaction-repository.port.js';
import type { WriteBatch } from '../../../../../src/shared/application/ports/unit-of-work.port.js';
import { unwrap } from '../../domain/checkout.fixtures.js';
import { GEISHA, anOrder, setUpCheckout, type CheckoutHarness } from '../checkout.harness.js';

const REFERENCE = 'LAD-0000000001';

// La tienda cerró la transacción como ERROR (la pasarela rechazó la petición) y devolvió las 2 bolsas.
async function placeStoreClosed(options: Parameters<typeof setUpCheckout>[0] = {}): Promise<CheckoutHarness> {
  const harness = await setUpCheckout(options);
  harness.gateway.onCharge = () => ({ kind: 'rejected', reason: 'No reply' });
  unwrap(await harness.placeOrder.execute(anOrder()));
  harness.gateway.onCharge = () => ({ kind: 'unknown' });
  return harness;
}

describe('SettleTransaction after the store closed the transaction', () => {
  it('late APPROVED re-reserves and creates the delivery', async () => {
    const harness = await placeStoreClosed();
    expect(await harness.stockOf(GEISHA)).toBe(3);

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(view).toMatchObject({ status: 'APPROVED', reason: null, delivery: { status: 'PREPARING' } });
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect((await harness.transactions.findById('tx-1'))?.transaction.stockReserved).toBe(true);
  });

  it('late APPROVED without stock leaves the delivery ON_HOLD and logs the alert', async () => {
    const harness = await placeStoreClosed();
    // Otro pedido se lleva las bolsas que la tienda había devuelto: queda 1 y se necesitan 2.
    unwrap(await harness.placeOrder.execute(anOrder({ items: [{ productId: GEISHA, quantity: 2 }] })));
    const before = (await harness.transactions.findById('tx-1'))?.transaction.version ?? 0;

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(view).toMatchObject({ status: 'APPROVED', delivery: { status: 'ON_HOLD' } });
    expect(await harness.stockOf(GEISHA)).toBe(1);
    expect(harness.logger.at('error')).toEqual([
      expect.objectContaining({
        message: 'Paid without stock',
        context: { transactionId: 'tx-1', code: 'PAID_WITHOUT_STOCK' },
      }),
    ]);
    const stored = (await harness.transactions.findById('tx-1'))?.transaction;
    expect(stored?.stockReserved).toBe(false);
    expect(stored?.version).toBe(before + 1);
    expect(harness.notifier.events.at(-1)).toEqual({ transactionId: 'tx-1', status: 'APPROVED' });
  });

  it('logs the alert once, after the on-hold write, even when the first on-hold write loses a race', async () => {
    let sabotaged = false;
    const harness = await placeStoreClosed({
      decorateTransactions: (real) =>
        Object.assign(Object.create(real) as TransactionRepository, {
          stageSettlement: (
            batch: WriteBatch,
            input: Parameters<TransactionRepository['stageSettlement']>[1],
          ) => {
            const onHold = input.delivery?.status === 'ON_HOLD';
            if (onHold && !sabotaged) {
              sabotaged = true;
              // Una escritura anterior movió la versión: la condición falla.
              real.stageSettlement(batch, { ...input, expectedVersion: input.expectedVersion - 1 });
              return;
            }
            real.stageSettlement(batch, input);
          },
        }),
    });
    unwrap(await harness.placeOrder.execute(anOrder({ items: [{ productId: GEISHA, quantity: 2 }] })));

    const view = unwrap(
      await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(sabotaged).toBe(true);
    expect(view).toMatchObject({ status: 'APPROVED', delivery: { status: 'ON_HOLD' } });
    expect(harness.logger.at('error').map((entry) => entry.message)).toEqual(['Paid without stock']);
  });

  it('VOIDED after a payment that was on hold cancels the delivery without releasing bags that were never taken', async () => {
    const harness = await placeStoreClosed();
    unwrap(await harness.placeOrder.execute(anOrder({ items: [{ productId: GEISHA, quantity: 2 }] })));
    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' });

    const view = unwrap(await harness.settleTransaction.execute({ reference: REFERENCE, status: 'VOIDED' }));

    expect(view).toMatchObject({ status: 'VOIDED', delivery: { status: 'CANCELLED' } });
    expect(await harness.stockOf(GEISHA)).toBe(1);
  });

  it('VOIDED after a late APPROVED that did re-reserve gives the bags back', async () => {
    const harness = await placeStoreClosed();
    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'APPROVED' });

    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'VOIDED' });

    expect(await harness.stockOf(GEISHA)).toBe(3);
  });

  it.each(['DECLINED', 'VOIDED', 'ERROR'] as const)(
    'a gateway %s corrects the close without touching stock or delivery',
    async (status) => {
      const harness = await placeStoreClosed();
      const before = (await harness.transactions.findById('tx-1'))?.transaction.version ?? 0;

      const resolution = unwrap(await harness.settleTransaction.resolve({ reference: REFERENCE, status }));

      expect(resolution.changed).toBe(true);
      expect(resolution.stored.transaction).toMatchObject({
        status,
        closedBy: 'gateway',
        version: before + 1,
      });
      expect(resolution.stored.delivery).toBeNull();
      expect(await harness.stockOf(GEISHA)).toBe(3);
      expect(harness.notifier.events.at(-1)).toEqual({ transactionId: 'tx-1', status });
    },
  );

  it('once the gateway corrected the close, its status is final', async () => {
    const harness = await placeStoreClosed();
    await harness.settleTransaction.execute({ reference: REFERENCE, status: 'DECLINED' });

    const resolution = unwrap(
      await harness.settleTransaction.resolve({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(resolution.changed).toBe(false);
    expect(resolution.stored.transaction.status).toBe('DECLINED');
    expect(await harness.stockOf(GEISHA)).toBe(3);
  });
});

describe('SettleTransaction under concurrent writes', () => {
  // La primera vez que se lee por referencia, entrega la transacción como estaba antes de que otra escritura la cambiara.
  function staleReads(stale: () => StoredTransaction | null, times: number) {
    return (real: TransactionRepository): TransactionRepository => {
      let served = 0;
      return Object.assign(Object.create(real) as TransactionRepository, {
        findByReference: (reference: string): Promise<StoredTransaction | null> => {
          const copy = stale();
          if (copy === null || served >= times) return real.findByReference(reference);
          served += 1;
          return Promise.resolve(copy);
        },
      });
    };
  }

  async function withStaleCopy(times: number): Promise<CheckoutHarness> {
    let stale: StoredTransaction | null = null;
    const harness = await setUpCheckout({ decorateTransactions: staleReads(() => stale, times) });
    unwrap(await harness.placeOrder.execute(anOrder()));
    stale = await harness.transactions.findById('tx-1');
    // Otra resolución se adelanta: la copia guardada en `stale` deja de ser la actual.
    unwrap(await harness.settleTransaction.execute({ chargeId: 'ch-0', status: 'DECLINED' }));
    return harness;
  }

  it('re-reads and tries again when the stored version moved, and ends on the current state', async () => {
    const harness = await withStaleCopy(1);

    const resolution = unwrap(
      await harness.settleTransaction.resolve({ reference: REFERENCE, status: 'APPROVED' }),
    );

    expect(resolution.changed).toBe(false);
    expect(resolution.stored.transaction.status).toBe('DECLINED');
    expect(await harness.stockOf(GEISHA)).toBe(3);
  });

  it('gives up with an infrastructure error when the transaction keeps changing', async () => {
    const harness = await withStaleCopy(10);

    await expect(
      harness.settleTransaction.resolve({ reference: REFERENCE, status: 'APPROVED' }).match(
        () => 'ok',
        () => 'err',
      ),
    ).rejects.toThrow('kept changing');
  });
});
