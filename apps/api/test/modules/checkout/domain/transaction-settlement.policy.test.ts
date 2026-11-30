import { describe, expect, it } from '@jest/globals';

import type { Settlement, Transaction } from '../../../../src/modules/checkout/domain/transaction.entity.js';
import { LATER, NOW, aPendingTransaction, aTransaction, unwrap, unwrapErr } from './checkout.fixtures.js';

const NO_EFFECTS = {
  createDelivery: false,
  reReserveStock: false,
  releaseStock: false,
  cancelDelivery: false,
};

function changed(settlement: Settlement) {
  if (settlement.kind !== 'changed') throw new Error('Expected a changed settlement');
  return settlement;
}

/** Una transacción cerrada por la pasarela: solo la aprobada conserva el stock apartado. */
const gatewayClosed = (status: 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED'): Transaction =>
  aTransaction({ status, closedBy: 'gateway', stockReserved: status === 'APPROVED', version: 2 });

/** Una transacción que la tienda cerró como ERROR: el stock ya se devolvió. */
const storeClosed = (): Transaction =>
  aTransaction({ status: 'ERROR', closedBy: 'store', reason: 'Gone', stockReserved: false, version: 2 });

describe('Transaction.settle', () => {
  describe('from PENDING', () => {
    it('APPROVED creates the delivery and leaves the stock as it is', () => {
      const settlement = changed(
        unwrap(aTransaction().settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER)),
      );

      expect(settlement.transaction.status).toBe('APPROVED');
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.transaction.stockReserved).toBe(true);
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, createDelivery: true });
    });

    it.each(['DECLINED', 'ERROR', 'VOIDED'] as const)('%s gives the reserved stock back', (status) => {
      const settlement = changed(unwrap(aTransaction().settle({ status, closedBy: 'gateway' }, LATER)));

      expect(settlement.transaction.status).toBe(status);
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.transaction.stockReserved).toBe(false);
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, releaseStock: true });
    });
  });

  describe('from APPROVED', () => {
    it('VOIDED cancels the delivery and gives the stock back', () => {
      const settlement = changed(
        unwrap(gatewayClosed('APPROVED').settle({ status: 'VOIDED', closedBy: 'gateway' }, LATER)),
      );

      expect(settlement.transaction.status).toBe('VOIDED');
      expect(settlement.transaction.stockReserved).toBe(false);
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, cancelDelivery: true, releaseStock: true });
    });

    it.each(['DECLINED', 'ERROR'] as const)('%s is INVALID_TRANSITION', (status) => {
      const error = unwrapErr(gatewayClosed('APPROVED').settle({ status, closedBy: 'gateway' }, LATER));

      expect(error).toMatchObject({
        code: 'INVALID_TRANSITION',
        kind: 'conflict',
        details: { from: 'APPROVED', to: status },
      });
    });
  });

  describe('a final status from the gateway is definitive', () => {
    it.each(['DECLINED', 'ERROR', 'VOIDED'] as const)('%s never moves to another status', (from) => {
      for (const status of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
        if (status === from) continue;
        expect(gatewayClosed(from).settle({ status, closedBy: 'gateway' }, LATER).ok).toBe(false);
      }
    });

    it('APPROVED after a gateway-closed DECLINED is INVALID_TRANSITION', () => {
      const error = unwrapErr(
        gatewayClosed('DECLINED').settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER),
      );

      expect(error).toMatchObject({
        code: 'INVALID_TRANSITION',
        details: { from: 'DECLINED', to: 'APPROVED' },
      });
    });

    it('APPROVED after a gateway-closed ERROR is INVALID_TRANSITION', () => {
      const failed = gatewayClosed('ERROR');

      expect(failed.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER).ok).toBe(false);
    });

    it('a store ERROR does not take the close away from the gateway', () => {
      const failed = gatewayClosed('ERROR');

      const settlement = unwrap(failed.settle({ status: 'ERROR', closedBy: 'store' }, LATER));

      expect(settlement).toEqual({ kind: 'unchanged', transaction: failed });
      expect(settlement.transaction.closedBy).toBe('gateway');
    });
  });

  describe('a close decided by the store', () => {
    it('can be closed by the store from PENDING only as ERROR, with its reason', () => {
      const settlement = changed(
        unwrap(
          aTransaction().settle({ status: 'ERROR', closedBy: 'store', reason: 'Card token expired' }, LATER),
        ),
      );

      expect(settlement.transaction.status).toBe('ERROR');
      expect(settlement.transaction.closedBy).toBe('store');
      expect(settlement.transaction.reason).toBe('Card token expired');
      expect(settlement.transaction.stockReserved).toBe(false);
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, releaseStock: true });
    });

    it('is not a status the store can decide: DECLINED, VOIDED and APPROVED come from the gateway', () => {
      for (const status of ['APPROVED', 'DECLINED', 'VOIDED'] as const) {
        const error = unwrapErr(aTransaction().settle({ status, closedBy: 'store' }, LATER));

        expect(error).toMatchObject({ code: 'INVALID_TRANSITION', details: { from: 'PENDING', to: status } });
      }
    });

    it('a store ERROR repeated is unchanged and stays closed by the store', () => {
      const closed = storeClosed();

      const settlement = unwrap(
        closed.settle({ status: 'ERROR', closedBy: 'store', reason: 'Again' }, LATER),
      );

      expect(settlement).toEqual({ kind: 'unchanged', transaction: closed });
      expect(settlement.transaction.closedBy).toBe('store');
    });

    it('APPROVED after a store-closed ERROR re-reserves and creates the delivery', () => {
      const settlement = changed(
        unwrap(storeClosed().settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER)),
      );

      expect(settlement.transaction.status).toBe('APPROVED');
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.transaction.reason).toBeNull();
      expect(settlement.transaction.stockReserved).toBe(true);
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, reReserveStock: true, createDelivery: true });
    });

    it.each(['DECLINED', 'VOIDED', 'ERROR'] as const)(
      'a gateway %s after a store-closed ERROR corrects the close without effects',
      (status) => {
        const closed = storeClosed();

        const settlement = changed(
          unwrap(closed.settle({ status, closedBy: 'gateway', reason: 'Reported by the gateway' }, LATER)),
        );

        expect(settlement.effects).toEqual(NO_EFFECTS);
        expect(settlement.transaction.status).toBe(status);
        expect(settlement.transaction.closedBy).toBe('gateway');
        expect(settlement.transaction.reason).toBe('Reported by the gateway');
        expect(settlement.transaction.stockReserved).toBe(false);
        expect(settlement.transaction.version).toBe(closed.version + 1);
        expect(settlement.transaction.updatedAt).toEqual(LATER);
      },
    );

    it.each(['DECLINED', 'VOIDED', 'ERROR'] as const)(
      'once the gateway corrected the close to %s, that final status is definitive',
      (status) => {
        const corrected = changed(
          unwrap(storeClosed().settle({ status, closedBy: 'gateway' }, LATER)),
        ).transaction;

        for (const next of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
          const result = corrected.settle({ status: next, closedBy: 'gateway' }, LATER);

          if (next === status) {
            expect(unwrap(result).kind).toBe('unchanged');
          } else {
            expect(result.ok).toBe(false);
          }
        }
      },
    );
  });

  describe('a repeated status', () => {
    it('a repeated status is unchanged', () => {
      const approved = gatewayClosed('APPROVED');

      const settlement = unwrap(approved.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER));

      expect(settlement).toEqual({ kind: 'unchanged', transaction: approved });
      expect(settlement.transaction).toBe(approved);
    });

    it('is unchanged for every final status closed by the gateway', () => {
      for (const status of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
        const closed = gatewayClosed(status);

        expect(unwrap(closed.settle({ status, closedBy: 'gateway' }, LATER)).kind).toBe('unchanged');
      }
    });
  });

  describe('what a change leaves behind', () => {
    it('moves the version and the update date, and keeps the rest', () => {
      const pending = aTransaction({ version: 3 });

      const { transaction } = changed(
        unwrap(
          pending.settle({ status: 'DECLINED', closedBy: 'gateway', reason: 'Insufficient funds' }, LATER),
        ),
      );

      expect(transaction.version).toBe(4);
      expect(transaction.updatedAt).toEqual(LATER);
      expect(transaction.createdAt).toEqual(pending.createdAt);
      expect(transaction.reason).toBe('Insufficient funds');
      expect(transaction.reference.equals(pending.reference)).toBe(true);
      expect(pending.status).toBe('PENDING');
    });
  });
});

describe('Transaction stock bookkeeping', () => {
  it('a placed transaction has its stock reserved', () => {
    expect(aPendingTransaction().stockReserved).toBe(true);
  });

  it('PENDING to DECLINED releases the stock and clears the mark', () => {
    const pending = aPendingTransaction();

    const settlement = changed(unwrap(pending.settle({ status: 'DECLINED', closedBy: 'gateway' }, LATER)));

    expect(settlement.effects.releaseStock).toBe(true);
    expect(settlement.transaction.stockReserved).toBe(false);
    expect(pending.stockReserved).toBe(true);
  });

  it('a late APPROVED sets the mark again', () => {
    const store = storeClosed();
    expect(store.stockReserved).toBe(false);

    const late = changed(unwrap(store.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER)));

    expect(late.effects.reReserveStock).toBe(true);
    expect(late.transaction.stockReserved).toBe(true);
  });

  it('APPROVED to VOIDED after a late APPROVED with stock gives the bags back', () => {
    const late = lateApproved();

    const voided = changed(unwrap(late.settle({ status: 'VOIDED', closedBy: 'gateway' }, LATER)));

    expect(voided.effects).toEqual({ ...NO_EFFECTS, cancelDelivery: true, releaseStock: true });
    expect(voided.transaction.stockReserved).toBe(false);
  });

  it('APPROVED to VOIDED after the stock was on hold does not release bags that were never taken', () => {
    const onHold = lateApproved().withStockOnHold(LATER);
    expect(onHold.stockReserved).toBe(false);

    const voided = changed(unwrap(onHold.settle({ status: 'VOIDED', closedBy: 'gateway' }, LATER)));

    expect(voided.effects).toEqual({ ...NO_EFFECTS, cancelDelivery: true, releaseStock: false });
    expect(voided.transaction.status).toBe('VOIDED');
    expect(voided.transaction.stockReserved).toBe(false);
  });
});

/** Pendiente, cerrada por la tienda y luego aprobada por la pasarela: el stock se volvió a apartar. */
function lateApproved(): Transaction {
  const store = changed(
    unwrap(aPendingTransaction().settle({ status: 'ERROR', closedBy: 'store', reason: 'No reply' }, NOW)),
  ).transaction;
  return changed(unwrap(store.settle({ status: 'APPROVED', closedBy: 'gateway' }, NOW))).transaction;
}
