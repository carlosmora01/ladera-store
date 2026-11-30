import { describe, expect, it } from '@jest/globals';

import { Reference } from '../../../../src/modules/checkout/domain/reference.value-object.js';
import { REFERENCE_ALPHABET } from '../../../../src/modules/checkout/domain/reference.constants.js';
import { unwrap, unwrapErr } from './checkout.fixtures.js';

describe('Reference', () => {
  it('Reference.parse accepts LAD-7K2Q9DXM4P and rejects I, L, O and U', () => {
    expect(unwrap(Reference.parse('LAD-7K2Q9DXM4P')).value).toBe('LAD-7K2Q9DXM4P');

    for (const letter of ['I', 'L', 'O', 'U']) {
      const error = unwrapErr(Reference.parse(`LAD-7K2Q9DXM4${letter}`));

      expect(error).toMatchObject({
        code: 'INVALID_ORDER',
        kind: 'validation',
        details: { field: 'reference' },
      });
    }
  });

  it('rejects a wrong prefix or a wrong length', () => {
    const wrong = [
      '',
      'LAD-',
      'XYZ-7K2Q9DXM4P',
      '7K2Q9DXM4P',
      'LAD-7K2Q9DXM4',
      'LAD-7K2Q9DXM4PP',
      'LAD7K2Q9DXM4P',
    ];

    for (const raw of wrong) {
      expect(Reference.parse(raw).ok).toBe(false);
    }
  });

  it('accepts lowercase and surrounding spaces, and keeps the canonical uppercase form', () => {
    expect(unwrap(Reference.parse('  lad-7k2q9dxm4p ')).value).toBe('LAD-7K2Q9DXM4P');
    expect(Reference.parse('lad-7k2q9dxm4i').ok).toBe(false);
  });

  it('uses the Crockford base 32 alphabet: 32 symbols without I, L, O and U', () => {
    expect(REFERENCE_ALPHABET).toHaveLength(32);
    for (const letter of ['I', 'L', 'O', 'U']) {
      expect(REFERENCE_ALPHABET).not.toContain(letter);
    }
  });

  it('prints as its value and compares by value', () => {
    const first = unwrap(Reference.parse('LAD-7K2Q9DXM4P'));
    const same = unwrap(Reference.parse('lad-7k2q9dxm4p'));
    const other = unwrap(Reference.parse('LAD-0000000000'));

    expect(String(first)).toBe('LAD-7K2Q9DXM4P');
    expect(first.equals(same)).toBe(true);
    expect(first.equals(other)).toBe(false);
  });
});
