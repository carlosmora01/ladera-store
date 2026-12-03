import { describe, expect, it } from '@jest/globals';

import { Transaction } from '../../../../src/modules/checkout/domain/transaction.entity.js';
import {
  LATER,
  NOW,
  aCustomer,
  aPendingTransaction,
  aQuote,
  aReference,
  aShippingAddress,
  aTransaction,
  unwrap,
  unwrapErr,
} from './checkout.fixtures.js';

function placeWith(installments: number) {
  return Transaction.place({
    id: 'tx-1',
    reference: aReference(),
    quote: aQuote(),
    customer: aCustomer(),
    shipping: aShippingAddress(),
    installments,
    now: NOW,
  });
}

describe('Transaction.place', () => {
  it('creates a PENDING transaction with the frozen quote, the customer and the address', () => {
    const transaction = aPendingTransaction();

    expect(transaction.id).toBe('0193b2a0-7c1e-7f3a-9d2b-4e5f6a7b8c9d');
    expect(transaction.status).toBe('PENDING');
    expect(transaction.closedBy).toBeNull();
    expect(transaction.chargeId).toBeNull();
    expect(transaction.card).toBeNull();
    expect(transaction.reason).toBeNull();
    expect(transaction.version).toBe(1);
    expect(transaction.reference.value).toBe('LAD-7K2Q9DXM4P');
    expect(transaction.installments).toBe(3);
    expect(transaction.quote.total.amountInCents).toBe(38_794_000);
    expect(transaction.customer.customerId).toBe('CUS-1a2b3c4d5e6f7a8b9c0d');
    expect(transaction.customer.email).toBe('ana@example.com');
    expect(transaction.shipping.region).toBe('Bogotá D. C.');
    expect(transaction.createdAt).toEqual(NOW);
    expect(transaction.updatedAt).toEqual(NOW);
  });

  it('accepts from 1 to 36 installments', () => {
    expect(placeWith(1).ok).toBe(true);
    expect(placeWith(36).ok).toBe(true);
  });

  it('rejects 0, 37 and fractional installments', () => {
    for (const installments of [0, 37, 1.5, -2, Number.NaN]) {
      const error = unwrapErr(placeWith(installments));

      expect(error).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
        details: { field: 'installments' },
      });
    }
  });
});

describe('Transaction.withCharge', () => {
  it('records the charge id and the card and moves the version, staying PENDING', () => {
    const charged = aPendingTransaction().withCharge(
      { chargeId: 'ch-1', card: { brand: 'VISA', last4: '4242' } },
      LATER,
    );

    expect(charged.status).toBe('PENDING');
    expect(charged.chargeId).toBe('ch-1');
    expect(charged.card).toEqual({ brand: 'VISA', last4: '4242' });
    expect(charged.version).toBe(2);
    expect(charged.updatedAt).toEqual(LATER);
    expect(charged.createdAt).toEqual(NOW);
  });

  it('leaves the original transaction untouched', () => {
    const pending = aPendingTransaction();

    pending.withCharge({ chargeId: 'ch-1' }, LATER);

    expect(pending.chargeId).toBeNull();
    expect(pending.version).toBe(1);
  });

  it('keeps the known card when the gateway does not send one', () => {
    const withCard = aPendingTransaction().withCharge(
      { chargeId: 'ch-1', card: { brand: 'VISA', last4: '4242' } },
      NOW,
    );
    const adopted = withCard.withCharge({ chargeId: 'ch-1' }, LATER);

    expect(adopted.card).toEqual({ brand: 'VISA', last4: '4242' });
    expect(aPendingTransaction().withCharge({ chargeId: 'ch-1' }, LATER).card).toBeNull();
  });
});

describe('Transaction snapshot', () => {
  it('describes the whole transaction with plain data', () => {
    const snapshot = aPendingTransaction()
      .withCharge({ chargeId: 'ch-1', card: { brand: 'VISA', last4: '4242' } }, LATER)
      .toSnapshot();

    expect(snapshot).toMatchObject({
      id: '0193b2a0-7c1e-7f3a-9d2b-4e5f6a7b8c9d',
      reference: 'LAD-7K2Q9DXM4P',
      status: 'PENDING',
      closedBy: null,
      installments: 3,
      chargeId: 'ch-1',
      card: { brand: 'VISA', last4: '4242' },
      reason: null,
      stockReserved: true,
      version: 2,
      createdAt: NOW,
      updatedAt: LATER,
      customer: {
        customerId: 'CUS-1a2b3c4d5e6f7a8b9c0d',
        fullName: 'Ana María Torres',
        email: 'ana@example.com',
        phone: '3001234567',
      },
      shipping: {
        address: 'Carrera 7 # 71-21',
        addressDetail: 'Torre B, apto 502',
        city: 'Bogotá',
        region: 'Bogotá D. C.',
      },
    });
    expect(snapshot.quote.totalInCents).toBe(38_794_000);
    expect(snapshot.quote.lines).toHaveLength(3);
  });

  it('restores to an equal transaction', () => {
    const original = aPendingTransaction().withCharge({ chargeId: 'ch-1' }, LATER);

    const restored = Transaction.restore(original.toSnapshot());

    expect(restored.toSnapshot()).toEqual(original.toSnapshot());
    expect(restored.reference.equals(original.reference)).toBe(true);
    expect(restored.quote.total.equals(original.quote.total)).toBe(true);
  });

  it('refuses to restore a stored reference that is not valid', () => {
    const snapshot = aPendingTransaction().toSnapshot();

    expect(() => Transaction.restore({ ...snapshot, reference: 'not-a-reference' })).toThrow(RangeError);
  });

  it('does not share its dates with the caller', () => {
    const transaction = aPendingTransaction();

    transaction.toSnapshot().createdAt.setFullYear(1999);
    transaction.createdAt.setFullYear(1999);
    transaction.updatedAt.setFullYear(1999);

    expect(transaction.createdAt).toEqual(NOW);
    expect(transaction.updatedAt).toEqual(NOW);
  });

  it('does not share the dates it was built from', () => {
    const now = new Date(NOW);
    const transaction = unwrap(
      Transaction.place({
        id: 'tx-1',
        reference: aReference(),
        quote: aQuote(),
        customer: aCustomer(),
        shipping: aShippingAddress(),
        installments: 1,
        now,
      }),
    );

    now.setFullYear(1999);

    expect(transaction.createdAt).toEqual(NOW);
  });
});

describe('Transaction.withStockOnHold', () => {
  /** El resultado de un APPROVED tardío: cerrada por la tienda en la versión 2 y aprobada en la 3. */
  function lateApproved(): Transaction {
    const store = aTransaction({
      status: 'ERROR',
      closedBy: 'store',
      stockReserved: false,
      version: 2,
    });
    const settlement = unwrap(store.settle({ status: 'APPROVED', closedBy: 'gateway' }, NOW));
    if (settlement.kind !== 'changed') throw new Error('Expected a changed settlement');
    return settlement.transaction;
  }

  it('clears the reserved mark and keeps everything else', () => {
    const late = lateApproved();
    expect(late.stockReserved).toBe(true);

    const onHold = late.withStockOnHold(LATER);

    expect(onHold.stockReserved).toBe(false);
    expect(onHold.status).toBe('APPROVED');
    expect(onHold.closedBy).toBe('gateway');
    expect(onHold.updatedAt).toEqual(LATER);
  });

  it('does not move the version: it amends the settlement that is about to be written', () => {
    const late = lateApproved();

    expect(late.version).toBe(3);
    expect(late.withStockOnHold(LATER).version).toBe(3);
  });

  it('leaves the original transaction untouched', () => {
    const late = lateApproved();

    late.withStockOnHold(LATER);

    expect(late.stockReserved).toBe(true);
    expect(late.updatedAt).toEqual(NOW);
  });

  it('is a no-op when no stock is reserved', () => {
    const released = aTransaction({ status: 'DECLINED', closedBy: 'gateway', stockReserved: false });

    expect(released.withStockOnHold(LATER)).toBe(released);
  });

  it('keeps the mark in the snapshot and restores it', () => {
    const onHold = lateApproved().withStockOnHold(LATER);

    expect(onHold.toSnapshot().stockReserved).toBe(false);
    expect(aPendingTransaction().toSnapshot().stockReserved).toBe(true);
    expect(Transaction.restore(onHold.toSnapshot()).stockReserved).toBe(false);
    expect(Transaction.restore({ ...onHold.toSnapshot(), stockReserved: true }).stockReserved).toBe(true);
  });
});
