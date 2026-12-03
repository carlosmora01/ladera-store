import { describe, expect, it } from '@jest/globals';

import { Money } from '../../../src/shared/domain/money.value-object.js';

describe('Money', () => {
  it('adds and multiplies in cents', () => {
    const total = Money.ofCents(6_800_000).times(2).add(Money.ofCents(9_600_000));

    expect(total.amountInCents).toBe(23_200_000);
  });

  it('always carries the currency COP', () => {
    const currency: 'COP' = Money.ofCents(1).currency;

    expect(currency).toBe('COP');
  });

  it('zero is the neutral element of add', () => {
    expect(Money.zero.amountInCents).toBe(0);
    expect(Money.ofCents(500).add(Money.zero).equals(Money.ofCents(500))).toBe(true);
  });

  it('rejects negative and fractional amounts', () => {
    expect(() => Money.ofCents(-1)).toThrow(RangeError);
    expect(() => Money.ofCents(1.5)).toThrow(RangeError);
    expect(() => Money.ofCents(Number.NaN)).toThrow(RangeError);
    expect(() => Money.ofCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('rejects a negative or fractional factor in times', () => {
    expect(() => Money.ofCents(100).times(-1)).toThrow(RangeError);
    expect(() => Money.ofCents(100).times(0.5)).toThrow(RangeError);
  });

  it('times by zero gives zero', () => {
    expect(Money.ofCents(100).times(0).equals(Money.zero)).toBe(true);
  });

  it('rejects results beyond the safe integer range', () => {
    const huge = Money.ofCents(Number.MAX_SAFE_INTEGER);

    expect(() => huge.add(Money.ofCents(1))).toThrow(RangeError);
    expect(() => huge.times(2)).toThrow(RangeError);
  });

  it('percent rounds to the nearest cent', () => {
    expect(Money.ofCents(22_000_000).percent(19).amountInCents).toBe(4_180_000);
    expect(Money.ofCents(1_050).percent(19).amountInCents).toBe(200);
    expect(Money.ofCents(1_000).percent(0).equals(Money.zero)).toBe(true);
  });

  it('rejects a negative or fractional rate in percent', () => {
    expect(() => Money.ofCents(100).percent(-1)).toThrow(RangeError);
    expect(() => Money.ofCents(100).percent(0.5)).toThrow(RangeError);
  });

  it('equals compares amount', () => {
    expect(Money.ofCents(100).equals(Money.ofCents(100))).toBe(true);
    expect(Money.ofCents(100).equals(Money.ofCents(101))).toBe(false);
  });

  it('is immutable: operations return new instances', () => {
    const base = Money.ofCents(100);

    base.add(Money.ofCents(50));
    base.times(3);

    expect(base.amountInCents).toBe(100);
  });
});
