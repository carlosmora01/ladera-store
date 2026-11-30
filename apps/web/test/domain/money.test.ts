import { describe, expect, it } from '@jest/globals';

import { DELIVERY_FEE_IN_CENTS, formatCOP } from '../../src/domain/money';
import { money } from '../support/money-text';

describe('formatCOP', () => {
  it('shows integer cents as whole pesos', () => {
    expect(formatCOP(13_600_000)).toMatch(money('136.000'));
    expect(formatCOP(450_000)).toMatch(money('4.500'));
    expect(formatCOP(0)).toMatch(money('0'));
  });

  it('keeps the delivery fee of the footer in cents', () => {
    expect(DELIVERY_FEE_IN_CENTS).toBe(900_000);
    expect(formatCOP(DELIVERY_FEE_IN_CENTS)).toMatch(money('9.000'));
  });
});
