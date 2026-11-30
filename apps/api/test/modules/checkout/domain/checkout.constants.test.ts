import { describe, expect, it } from '@jest/globals';

import {
  BASE_FEE_IN_CENTS,
  DELIVERY_FEE_IN_CENTS,
  DELIVERY_WINDOW,
  IDEMPOTENCY_TTL_MS,
  INSTALLMENTS,
  MAX_BAGS_PER_COFFEE,
  MAX_COFFEES_PER_ORDER,
  PENDING_SYNC_INTERVAL_MS,
  RECONCILE_AFTER_MS,
  RECONCILE_RECHECK_MS,
  UNCHARGED_CLOSE_AFTER_MS,
  UNCHARGED_LOOKUP_AFTER_MS,
} from '../../../../src/modules/checkout/domain/checkout.constants.js';

describe('checkout constants', () => {
  it('keep the values of the mockup, in cents of COP', () => {
    expect(BASE_FEE_IN_CENTS).toBe(2_900 * 100);
    expect(DELIVERY_FEE_IN_CENTS).toBe(9_000 * 100);
    expect(MAX_BAGS_PER_COFFEE).toBe(5);
    expect(MAX_COFFEES_PER_ORDER).toBe(6);
    expect(INSTALLMENTS).toEqual({ min: 1, max: 36 });
    expect(DELIVERY_WINDOW).toEqual({ fromBusinessDays: 2, toBusinessDays: 4 });
  });

  it('keep the payment timings of the design, in milliseconds', () => {
    expect(PENDING_SYNC_INTERVAL_MS).toBe(5 * 1_000);
    expect(RECONCILE_AFTER_MS).toBe(2 * 60 * 1_000);
    expect(RECONCILE_RECHECK_MS).toBe(4 * 60 * 1_000);
    expect(UNCHARGED_LOOKUP_AFTER_MS).toBe(RECONCILE_AFTER_MS);
    expect(UNCHARGED_CLOSE_AFTER_MS).toBe(24 * 60 * 60 * 1_000);
    expect(IDEMPOTENCY_TTL_MS).toBe(24 * 60 * 60 * 1_000);
  });
});
