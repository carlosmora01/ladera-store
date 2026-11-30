import { describe, expect, it } from '@jest/globals';

import { money } from './money-text';

describe('money', () => {
  it('matches the amount after a dollar sign with a non-breaking or a normal space', () => {
    expect(money('136.000').test('Total $\u00a0136.000')).toBe(true);
    expect(money('136.000').test('Total $ 136.000')).toBe(true);
  });

  it('does not match a longer amount or a different one', () => {
    expect(money('36.000').test('$ 136.000')).toBe(false);
    expect(money('136.000').test('$ 136.0001')).toBe(false);
    expect(money('136.000').test('$ 136x000')).toBe(false);
  });
});
