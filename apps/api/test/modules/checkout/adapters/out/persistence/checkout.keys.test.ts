import { describe, expect, it } from '@jest/globals';

import {
  chargeKey,
  customerKey,
  deliveryKey,
  flatKey,
  idempotencyKey,
  pendingIndexSortKey,
  referenceKey,
  transactionKey,
} from '../../../../../../src/modules/checkout/adapters/out/persistence/checkout.keys.js';

describe('checkout keys', () => {
  it('follow the data model of the design', () => {
    expect(transactionKey('tx-1')).toEqual({ PK: 'TRANSACTION#tx-1', SK: 'TRANSACTION' });
    expect(deliveryKey('tx-1')).toEqual({ PK: 'TRANSACTION#tx-1', SK: 'DELIVERY' });
    expect(referenceKey('LAD-7K2Q9DXM4P')).toEqual({ PK: 'REFERENCE#LAD-7K2Q9DXM4P', SK: 'REFERENCE' });
    expect(chargeKey('ch-1')).toEqual({ PK: 'CHARGE#ch-1', SK: 'CHARGE' });
    expect(customerKey('ana@example.com')).toEqual({ PK: 'CUSTOMER#ana@example.com', SK: 'CUSTOMER' });
    expect(idempotencyKey('key-1')).toEqual({ PK: 'IDEMPOTENCY#key-1', SK: 'IDEMPOTENCY' });
  });

  it('sorts the pending index by creation date, then by id', () => {
    const early = pendingIndexSortKey(new Date('2026-12-01T09:00:00.000Z'), 'b');
    const late = pendingIndexSortKey(new Date('2026-12-01T10:00:00.000Z'), 'a');

    expect(early).toBe('2026-12-01T09:00:00.000Z#b');
    expect([late, early].sort()).toEqual([early, late]);
  });

  it('flatKey tells two keys apart', () => {
    expect(flatKey(transactionKey('tx-1'))).not.toBe(flatKey(deliveryKey('tx-1')));
    expect(flatKey(transactionKey('tx-1'))).toBe(flatKey(transactionKey('tx-1')));
  });
});
