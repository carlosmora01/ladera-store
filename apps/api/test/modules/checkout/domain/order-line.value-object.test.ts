import { describe, expect, it } from '@jest/globals';

import { OrderLine } from '../../../../src/modules/checkout/domain/order-line.value-object.js';
import { unwrap, unwrapErr } from './checkout.fixtures.js';

describe('OrderLine', () => {
  it('keeps the coffee and the number of bags', () => {
    const line = unwrap(OrderLine.create({ productId: 'geisha-narino', quantity: 2 }));

    expect(line.productId).toBe('geisha-narino');
    expect(line.quantity).toBe(2);
  });

  it('accepts from 1 to 5 bags', () => {
    for (const quantity of [1, 2, 3, 4, 5]) {
      expect(OrderLine.create({ productId: 'geisha-narino', quantity }).ok).toBe(true);
    }
  });

  it('rejects 0 and 6 bags', () => {
    for (const quantity of [0, 6]) {
      const error = unwrapErr(OrderLine.create({ productId: 'geisha-narino', quantity }));

      expect(error).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
        details: { field: 'quantity' },
      });
    }
  });

  it('rejects negative and fractional bags', () => {
    expect(OrderLine.create({ productId: 'geisha-narino', quantity: -1 }).ok).toBe(false);
    expect(OrderLine.create({ productId: 'geisha-narino', quantity: 1.5 }).ok).toBe(false);
    expect(OrderLine.create({ productId: 'geisha-narino', quantity: Number.NaN }).ok).toBe(false);
  });

  it('rejects a blank product id', () => {
    const error = unwrapErr(OrderLine.create({ productId: '   ', quantity: 1 }));

    expect(error).toMatchObject({ code: 'INVALID_ORDER', details: { field: 'productId' } });
  });
});
