import { describe, expect, it } from '@jest/globals';

import { isReference, normalizeReference, REFERENCE_PATTERN } from '../../src/domain/reference';

describe('isReference', () => {
  it('accepts LAD-7K2Q9DXM4P', () => {
    expect(isReference('LAD-7K2Q9DXM4P')).toBe(true);
    expect(REFERENCE_PATTERN.test('LAD-0123456789')).toBe(true);
  });

  it('rejects I, L, O and U', () => {
    for (const letter of ['I', 'L', 'O', 'U']) {
      expect(isReference(`LAD-7K2Q9DXM4${letter}`)).toBe(false);
    }
  });

  it('rejects the wrong shape', () => {
    expect(isReference('lad-7k2q9dxm4p')).toBe(false);
    expect(isReference('LAD-7K2Q9DXM4')).toBe(false);
    expect(isReference('LAD-7K2Q9DXM4PP')).toBe(false);
    expect(isReference('7K2Q9DXM4P')).toBe(false);
    expect(isReference(' LAD-7K2Q9DXM4P')).toBe(false);
    expect(isReference('LAD-7K2Q9DXM4P\n')).toBe(false);
  });
});

describe('normalizeReference', () => {
  it('trims, uppercases and turns the look-alike letters after the prefix into digits', () => {
    expect(normalizeReference(' lad-7k2q9dxm4o ')).toBe('LAD-7K2Q9DXM40');
    expect(normalizeReference('LAD-IL0O1LOIL1')).toBe('LAD-1100110111');
  });

  it('does not touch the LAD prefix', () => {
    expect(normalizeReference('lad-7k2q9dxm4p')).toBe('LAD-7K2Q9DXM4P');
  });

  it('removes the spaces inside', () => {
    expect(normalizeReference('LAD- 7K2Q 9DXM 4P')).toBe('LAD-7K2Q9DXM4P');
  });

  it('leaves a text without the prefix as typed, only in uppercase', () => {
    expect(normalizeReference(' oil ')).toBe('OIL');
  });

  it('gives something isReference accepts when the person confused the letters', () => {
    expect(isReference(normalizeReference(' lad-7k2q9dxm4o '))).toBe(true);
  });
});
