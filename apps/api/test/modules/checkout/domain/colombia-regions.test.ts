import { describe, expect, it } from '@jest/globals';

import {
  COLOMBIA_REGIONS,
  isColombiaRegion,
} from '../../../../src/modules/checkout/domain/colombia-regions.js';

describe('COLOMBIA_REGIONS', () => {
  it('lists the 32 departments plus Bogotá D. C., without repeats', () => {
    expect(COLOMBIA_REGIONS).toHaveLength(33);
    expect(new Set(COLOMBIA_REGIONS).size).toBe(33);
  });

  it('keeps the official names with their accents', () => {
    const accented = ['Atlántico', 'Bogotá D. C.', 'Bolívar', 'Boyacá', 'Caquetá', 'Chocó', 'Córdoba'];
    const more = ['Guainía', 'Nariño', 'Quindío', 'San Andrés y Providencia', 'Vaupés'];

    for (const name of [...accented, ...more]) {
      expect(isColombiaRegion(name)).toBe(true);
    }
  });

  it('compares exactly: no case folding and no missing accents', () => {
    expect(isColombiaRegion('atlántico')).toBe(false);
    expect(isColombiaRegion('Atlantico')).toBe(false);
    expect(isColombiaRegion('Bogotá D.C.')).toBe(false);
  });
});
