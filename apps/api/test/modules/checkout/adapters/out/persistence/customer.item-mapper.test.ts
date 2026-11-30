import { describe, expect, it } from '@jest/globals';

import {
  mergeCustomerItem,
  toCustomerItem,
} from '../../../../../../src/modules/checkout/adapters/out/persistence/customer.item-mapper.js';
import { CUSTOMER_KEEPS_FIRST } from '../../../../../../src/modules/checkout/adapters/out/persistence/customer-item.constants.js';

const purchase = {
  customerId: 'CUS-1',
  email: 'ana@example.com',
  fullName: 'Ana Torres',
  phone: '3001234567',
  at: new Date('2026-12-01T15:00:00.000Z'),
};

describe('customer item mapper', () => {
  it('writes the customer under its normalized email, first and last purchase being the same day one', () => {
    expect(toCustomerItem(purchase)).toEqual({
      PK: 'CUSTOMER#ana@example.com',
      SK: 'CUSTOMER',
      entityType: 'Customer',
      customerId: 'CUS-1',
      email: 'ana@example.com',
      fullName: 'Ana Torres',
      phone: '3001234567',
      firstPurchaseAt: '2026-12-01T15:00:00.000Z',
      lastPurchaseAt: '2026-12-01T15:00:00.000Z',
    });
  });

  it('names the attributes that keep their first value', () => {
    expect(CUSTOMER_KEEPS_FIRST).toEqual(['customerId', 'firstPurchaseAt']);
  });

  it('merging over an existing customer keeps its first id and purchase and takes the rest', () => {
    const existing = toCustomerItem(purchase);
    const later = toCustomerItem({
      ...purchase,
      customerId: 'CUS-2',
      fullName: 'Ana M. Torres',
      at: new Date('2026-12-05T10:00:00.000Z'),
    });

    expect(mergeCustomerItem(existing, later)).toEqual({
      ...later,
      customerId: 'CUS-1',
      firstPurchaseAt: '2026-12-01T15:00:00.000Z',
    });
  });

  it('merging without an existing customer is the new item', () => {
    const item = toCustomerItem(purchase);

    expect(mergeCustomerItem(undefined, item)).toEqual(item);
  });
});
