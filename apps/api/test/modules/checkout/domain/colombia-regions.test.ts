import { describe, expect, it } from '@jest/globals';

import { COLOMBIA_REGIONS } from '../../../../src/modules/checkout/domain/colombia-regions.constants.js';
import { isColombiaRegion } from '../../../../src/modules/checkout/domain/colombia-regions.rules.js';

// Escrita aparte del código: los 32 departamentos con sus nombres oficiales y Bogotá D. C.
const EXPECTED_REGIONS = [
  'Amazonas',
  'Antioquia',
  'Arauca',
  'Atlántico',
  'Bogotá D. C.',
  'Bolívar',
  'Boyacá',
  'Caldas',
  'Caquetá',
  'Casanare',
  'Cauca',
  'Cesar',
  'Chocó',
  'Córdoba',
  'Cundinamarca',
  'Guainía',
  'Guaviare',
  'Huila',
  'La Guajira',
  'Magdalena',
  'Meta',
  'Nariño',
  'Norte de Santander',
  'Putumayo',
  'Quindío',
  'Risaralda',
  'San Andrés y Providencia',
  'Santander',
  'Sucre',
  'Tolima',
  'Valle del Cauca',
  'Vaupés',
  'Vichada',
];

describe('COLOMBIA_REGIONS', () => {
  it('lists the 32 departments plus Bogotá D. C., without repeats', () => {
    expect(EXPECTED_REGIONS).toHaveLength(33);
    expect(COLOMBIA_REGIONS).toHaveLength(33);
    expect(new Set(COLOMBIA_REGIONS).size).toBe(33);
  });

  it('is exactly the official list, with its accents', () => {
    expect([...COLOMBIA_REGIONS].sort()).toEqual([...EXPECTED_REGIONS].sort());
  });

  it('accepts every name of the list', () => {
    for (const name of EXPECTED_REGIONS) {
      expect(isColombiaRegion(name)).toBe(true);
    }
  });

  it('compares exactly: no case folding and no missing accents', () => {
    expect(isColombiaRegion('atlántico')).toBe(false);
    expect(isColombiaRegion('Atlantico')).toBe(false);
    expect(isColombiaRegion('Bogotá D.C.')).toBe(false);
  });
});
