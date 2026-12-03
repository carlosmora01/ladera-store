import { describe, expect, it } from '@jest/globals';

import {
  fromDeliveryItem,
  fromIdempotencyItem,
  fromLinkItem,
  fromTransactionItem,
  toChargeItem,
  toDeliveryItem,
  toIdempotencyItem,
  toReferenceItem,
  toTransactionItem,
} from '../../../../../../src/modules/checkout/adapters/out/persistence/transaction.item-mapper.js';
import { Delivery } from '../../../../../../src/modules/checkout/domain/delivery.entity.js';
import {
  LATER,
  aPendingTransaction,
  aShippingAddress,
  aTransaction,
  unwrap,
} from '../../../domain/checkout.fixtures.js';

describe('transaction item mapper', () => {
  it('puts a pending transaction on the pending index, oldest key first', () => {
    const transaction = aPendingTransaction();

    const item = toTransactionItem(transaction.toSnapshot());

    expect(item).toMatchObject({
      PK: `TRANSACTION#${transaction.id}`,
      SK: 'TRANSACTION',
      entityType: 'Transaction',
      GSI1PK: 'PENDING',
      GSI1SK: `2026-12-01T15:00:00.000Z#${transaction.id}`,
    });
  });

  it('keeps a settled transaction off the pending index', () => {
    const settled = aTransaction({ status: 'DECLINED', closedBy: 'gateway', stockReserved: false });

    const item = toTransactionItem(settled.toSnapshot());

    expect(item).not.toHaveProperty('GSI1PK');
    expect(item).not.toHaveProperty('GSI1SK');
  });

  it('reads a transaction stored before VAT as VAT 0', () => {
    const legacy: Record<string, unknown> = { ...toTransactionItem(aPendingTransaction().toSnapshot()) };
    delete legacy.vatInCents;

    expect(fromTransactionItem(legacy).quote.vat.amountInCents).toBe(0);
  });

  it('writes the frozen quote, the customer, the shipping address and dates as ISO text', () => {
    const item = toTransactionItem(aPendingTransaction().toSnapshot());

    expect(item).toMatchObject({
      reference: 'LAD-7K2Q9DXM4P',
      status: 'PENDING',
      productAmountInCents: 31_600_000,
      vatInCents: 6_004_000,
      totalInCents: 38_794_000,
      baseFeeInCents: 290_000,
      deliveryFeeInCents: 900_000,
      bags: 4,
      installments: 3,
      stockReserved: true,
      version: 1,
      createdAt: '2026-12-01T15:00:00.000Z',
      updatedAt: '2026-12-01T15:00:00.000Z',
      customer: { customerId: 'CUS-1a2b3c4d5e6f7a8b9c0d', email: 'ana@example.com' },
      shipping: { city: 'Bogotá', region: 'Bogotá D. C.' },
    });
    expect(item.lines).toHaveLength(3);
  });

  it('stores an absent closer, charge, card and reason as null, so a later write can clear them', () => {
    const item = toTransactionItem(aPendingTransaction().toSnapshot());

    expect(item).toMatchObject({ closedBy: null, chargeId: null, card: null, reason: null });
  });

  it('round-trips every field of the snapshot', () => {
    const transaction = aPendingTransaction().withCharge(
      { chargeId: 'ch-1', card: { brand: 'VISA', last4: '4242' } },
      LATER,
    );
    const settled = unwrap(
      transaction.settle({ status: 'ERROR', closedBy: 'store', reason: 'No reply' }, LATER),
    );
    if (settled.kind !== 'changed') throw new Error('Expected a changed settlement');

    for (const original of [transaction, settled.transaction]) {
      const restored = fromTransactionItem(toTransactionItem(original.toSnapshot()));

      expect(restored.toSnapshot()).toEqual(original.toSnapshot());
    }
  });

  it('round-trips an address without detail', () => {
    const snapshot = aPendingTransaction().toSnapshot();
    const { address, city, region } = snapshot.shipping;
    const withoutDetail = { address, city, region };

    const item = toTransactionItem({ ...snapshot, shipping: withoutDetail });

    expect(item.shipping).not.toHaveProperty('addressDetail');
    expect(fromTransactionItem(item).toSnapshot().shipping).toEqual(withoutDetail);
  });

  it('rejects an item without stockReserved: there are no legacy items', () => {
    const item = toTransactionItem(aPendingTransaction().toSnapshot());
    const legacy = Object.fromEntries(
      Object.entries(item).filter(([attribute]) => attribute !== 'stockReserved'),
    );

    expect(() => fromTransactionItem(legacy)).toThrow();
  });

  it('rejects corrupt items instead of guessing', () => {
    const item = toTransactionItem(aPendingTransaction().toSnapshot());

    expect(() => fromTransactionItem({ ...item, status: 'LOST' })).toThrow();
    expect(() => fromTransactionItem({ ...item, closedBy: 'nobody' })).toThrow();
    expect(() => fromTransactionItem({ ...item, version: '1' })).toThrow();
    expect(() => fromTransactionItem({ ...item, createdAt: 'yesterday' })).toThrow();
    expect(() => fromTransactionItem({ ...item, lines: [{ productId: 'x' }] })).toThrow();
    expect(() => fromTransactionItem(null)).toThrow();
  });

  it('rejects an item whose entity type is not Transaction', () => {
    const item = toTransactionItem(aPendingTransaction().toSnapshot());

    expect(() => fromTransactionItem({ ...item, entityType: 'Delivery' })).toThrow('entityType');
    expect(() => fromTransactionItem({ ...item, entityType: undefined })).toThrow('entityType');
  });
});

describe('delivery item mapper', () => {
  const delivery = Delivery.schedule({
    id: 'del-1',
    transactionId: 'tx-1',
    address: aShippingAddress(),
    approvedAt: LATER,
    status: 'ON_HOLD',
  });

  it('lives next to its transaction and round-trips', () => {
    const item = toDeliveryItem(delivery.toSnapshot());

    expect(item).toMatchObject({
      PK: 'TRANSACTION#tx-1',
      SK: 'DELIVERY',
      entityType: 'Delivery',
      id: 'del-1',
      status: 'ON_HOLD',
    });
    expect(fromDeliveryItem(item).toSnapshot()).toEqual(delivery.toSnapshot());
  });

  it('rejects a corrupt delivery', () => {
    const item = toDeliveryItem(delivery.toSnapshot());

    expect(() => fromDeliveryItem({ ...item, status: 'LOST' })).toThrow();
    expect(() => fromDeliveryItem({ ...item, estimatedTo: 'soon' })).toThrow();
    expect(() => fromDeliveryItem({ ...item, entityType: 'Transaction' })).toThrow('entityType');
    expect(() => fromDeliveryItem({ ...item, entityType: undefined })).toThrow('entityType');
  });
});

describe('link and idempotency items', () => {
  it('a reference and a charge point to their transaction', () => {
    expect(toReferenceItem('LAD-7K2Q9DXM4P', 'tx-1')).toEqual({
      PK: 'REFERENCE#LAD-7K2Q9DXM4P',
      SK: 'REFERENCE',
      entityType: 'Reference',
      transactionId: 'tx-1',
    });
    expect(toChargeItem('ch-1', 'tx-1')).toEqual({
      PK: 'CHARGE#ch-1',
      SK: 'CHARGE',
      entityType: 'Charge',
      transactionId: 'tx-1',
    });
    expect(fromLinkItem(toChargeItem('ch-1', 'tx-1'), 'Charge')).toBe('tx-1');
    expect(fromLinkItem(toReferenceItem('LAD-7K2Q9DXM4P', 'tx-1'), 'Reference')).toBe('tx-1');
    expect(() => fromLinkItem({ PK: 'CHARGE#ch-1', entityType: 'Charge' }, 'Charge')).toThrow();
  });

  it('a link is read only as the entity type it was asked for', () => {
    const charge = toChargeItem('ch-1', 'tx-1');

    expect(() => fromLinkItem(charge, 'Reference')).toThrow('entityType');
    expect(() => fromLinkItem({ ...charge, entityType: undefined }, 'Charge')).toThrow('entityType');
  });

  it('an idempotency key carries its hash and a TTL in epoch seconds', () => {
    const item = toIdempotencyItem({
      key: 'key-1',
      requestHash: 'hash-1',
      transactionId: 'tx-1',
      expiresAt: new Date('2026-12-02T15:00:00.999Z'),
    });

    expect(item).toEqual({
      PK: 'IDEMPOTENCY#key-1',
      SK: 'IDEMPOTENCY',
      entityType: 'Idempotency',
      requestHash: 'hash-1',
      transactionId: 'tx-1',
      expiresAt: Date.parse('2026-12-02T15:00:00.000Z') / 1000,
    });
    const before = new Date('2026-12-02T14:59:59.000Z');
    expect(fromIdempotencyItem(item, before)).toEqual({ requestHash: 'hash-1', transactionId: 'tx-1' });
    expect(fromIdempotencyItem(item, new Date('2026-12-02T15:00:00.000Z'))).toBeNull();
    expect(() => fromIdempotencyItem({ requestHash: 'hash-1' }, before)).toThrow();
    expect(() => fromIdempotencyItem({ ...item, entityType: 'Charge' }, before)).toThrow('entityType');
    expect(() => fromIdempotencyItem({ ...item, entityType: undefined }, before)).toThrow('entityType');
  });
});
