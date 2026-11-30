import { describe, expect, it } from '@jest/globals';

import {
  amountMismatch,
  idempotencyKeyReused,
  invalidOrder,
  invalidTransition,
  outOfStock,
  productNotFound,
  transactionNotFound,
} from '../../../../src/modules/checkout/domain/checkout.errors.js';

describe('checkout errors', () => {
  it('INVALID_ORDER is a validation error that names the field', () => {
    expect(invalidOrder('phone', 'Bad phone.')).toEqual({
      code: 'INVALID_ORDER',
      kind: 'validation',
      message: 'Bad phone.',
      details: { field: 'phone' },
    });
  });

  it('PRODUCT_NOT_FOUND is a not_found error that names the product', () => {
    expect(productNotFound('geisha-narino')).toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      kind: 'not_found',
      details: { productId: 'geisha-narino' },
    });
  });

  it('OUT_OF_STOCK is a conflict that lists the shortages', () => {
    const shortages = [{ productId: 'geisha-narino', available: 1 }];

    expect(outOfStock(shortages)).toMatchObject({
      code: 'OUT_OF_STOCK',
      kind: 'conflict',
      details: { shortages },
    });
  });

  it('AMOUNT_MISMATCH is a conflict that carries the new quote', () => {
    const quote = { total: { amountInCents: 1, currency: 'COP' } };

    expect(amountMismatch(quote)).toMatchObject({
      code: 'AMOUNT_MISMATCH',
      kind: 'conflict',
      details: { quote },
    });
  });

  it('IDEMPOTENCY_KEY_REUSED is unprocessable', () => {
    expect(idempotencyKeyReused()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED', kind: 'unprocessable' });
  });

  it('TRANSACTION_NOT_FOUND is a not_found error', () => {
    expect(transactionNotFound()).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', kind: 'not_found' });
  });

  it('INVALID_TRANSITION is a conflict that names both statuses', () => {
    expect(invalidTransition('DECLINED', 'APPROVED')).toMatchObject({
      code: 'INVALID_TRANSITION',
      kind: 'conflict',
      details: { from: 'DECLINED', to: 'APPROVED' },
    });
  });
});
