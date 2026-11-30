import { describe, expect, it } from '@jest/globals';

import type { Settlement, Transaction } from '../../../../src/modules/checkout/domain/transaction.entity.js';
import { LATER, aTransaction, unwrap, unwrapErr } from './checkout.fixtures.js';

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

describe('Transaction.settle', () => {
  describe('from PENDING', () => {
    it('APPROVED creates the delivery and leaves the stock as it is', () => {
      const settlement = changed(
        unwrap(aTransaction().settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER)),
      );

      expect(settlement.transaction.status).toBe('APPROVED');
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, createDelivery: true });
    });

    it.each(['DECLINED', 'ERROR', 'VOIDED'] as const)('%s gives the reserved stock back', (status) => {
      const settlement = changed(unwrap(aTransaction().settle({ status, closedBy: 'gateway' }, LATER)));

      expect(settlement.transaction.status).toBe(status);
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, releaseStock: true });
    });
  });

  describe('from APPROVED', () => {
    it('VOIDED cancels the delivery and gives the stock back', () => {
      const approved = aTransaction({ status: 'APPROVED', closedBy: 'gateway', version: 2 });

      const settlement = changed(unwrap(approved.settle({ status: 'VOIDED', closedBy: 'gateway' }, LATER)));

      expect(settlement.transaction.status).toBe('VOIDED');
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, cancelDelivery: true, releaseStock: true });
    });

    it.each(['DECLINED', 'ERROR'] as const)('%s is INVALID_TRANSITION', (status) => {
      const approved = aTransaction({ status: 'APPROVED', closedBy: 'gateway' });

      const error = unwrapErr(approved.settle({ status, closedBy: 'gateway' }, LATER));

      expect(error).toMatchObject({
        code: 'INVALID_TRANSITION',
        kind: 'conflict',
        details: { from: 'APPROVED', to: status },
      });
    });
  });

  describe('a final status from the gateway is definitive', () => {
    it.each(['DECLINED', 'VOIDED'] as const)('%s never moves to another status', (from) => {
      const closed = aTransaction({ status: from, closedBy: 'gateway' });

      for (const status of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
        if (status === from) continue;
        expect(closed.settle({ status, closedBy: 'gateway' }, LATER).ok).toBe(false);
      }
    });

    it('APPROVED after a gateway-closed DECLINED is INVALID_TRANSITION', () => {
      const declined = aTransaction({ status: 'DECLINED', closedBy: 'gateway' });

      const error = unwrapErr(declined.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER));

      expect(error).toMatchObject({
        code: 'INVALID_TRANSITION',
        details: { from: 'DECLINED', to: 'APPROVED' },
      });
    });

    it('APPROVED after a gateway-closed ERROR is INVALID_TRANSITION', () => {
      const failed = aTransaction({ status: 'ERROR', closedBy: 'gateway' });

      expect(failed.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER).ok).toBe(false);
    });
  });

  describe('a close decided by the store', () => {
    const storeClosed = (): Transaction =>
      aTransaction({ status: 'ERROR', closedBy: 'store', reason: 'Gone' });

    it('APPROVED after a store-closed ERROR re-reserves and creates the delivery', () => {
      const settlement = changed(
        unwrap(storeClosed().settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER)),
      );

      expect(settlement.transaction.status).toBe('APPROVED');
      expect(settlement.transaction.closedBy).toBe('gateway');
      expect(settlement.transaction.reason).toBeNull();
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, reReserveStock: true, createDelivery: true });
    });

    it('can be closed by the store from PENDING only as ERROR, with its reason', () => {
      const settlement = changed(
        unwrap(
          aTransaction().settle({ status: 'ERROR', closedBy: 'store', reason: 'Card token expired' }, LATER),
        ),
      );

      expect(settlement.transaction.status).toBe('ERROR');
      expect(settlement.transaction.closedBy).toBe('store');
      expect(settlement.transaction.reason).toBe('Card token expired');
      expect(settlement.effects).toEqual({ ...NO_EFFECTS, releaseStock: true });
    });

    it('is not a status the store can decide: DECLINED, VOIDED and APPROVED come from the gateway', () => {
      for (const status of ['APPROVED', 'DECLINED', 'VOIDED'] as const) {
        const error = unwrapErr(aTransaction().settle({ status, closedBy: 'store' }, LATER));

        expect(error).toMatchObject({ code: 'INVALID_TRANSITION', details: { from: 'PENDING', to: status } });
      }
    });

    it('other gateway statuses after a store-closed ERROR are INVALID_TRANSITION', () => {
      for (const status of ['DECLINED', 'VOIDED'] as const) {
        expect(storeClosed().settle({ status, closedBy: 'gateway' }, LATER).ok).toBe(false);
      }
    });

    it('an ERROR reported by the gateway afterwards is unchanged', () => {
      const settlement = unwrap(storeClosed().settle({ status: 'ERROR', closedBy: 'gateway' }, LATER));

      expect(settlement.kind).toBe('unchanged');
    });
  });

  describe('a repeated status', () => {
    it('a repeated status is unchanged', () => {
      const approved = aTransaction({ status: 'APPROVED', closedBy: 'gateway', version: 2 });

      const settlement = unwrap(approved.settle({ status: 'APPROVED', closedBy: 'gateway' }, LATER));

      expect(settlement).toEqual({ kind: 'unchanged', transaction: approved });
      expect(settlement.transaction).toBe(approved);
    });

    it('is unchanged for every final status', () => {
      for (const status of ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'] as const) {
        const closed = aTransaction({ status, closedBy: 'gateway' });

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
