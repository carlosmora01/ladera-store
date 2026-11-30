import { describe, expect, it } from '@jest/globals';

import { canonicalCity, CITIES, CITY_REGION, REGIONS, regionForCity } from '../../src/domain/places';

describe('REGIONS', () => {
  it('has 33 entries including Bogotá D. C.', () => {
    expect(REGIONS).toHaveLength(33);
    expect(new Set(REGIONS).size).toBe(33);
    expect(REGIONS).toContain('Bogotá D. C.');
    expect(REGIONS).not.toContain('Bogotá D.C.');
  });

  it('is the list the backend accepts, in alphabetical order', () => {
    expect([...REGIONS].sort((a, b) => a.localeCompare(b, 'es'))).toEqual([...REGIONS]);
  });
});

describe('CITY_REGION', () => {
  it('has a region the backend accepts for every city', () => {
    for (const [city, region] of Object.entries(CITY_REGION)) {
      expect({ city, known: REGIONS.includes(region) }).toEqual({ city, known: true });
    }
  });

  it('lists the cities in alphabetical order', () => {
    expect(CITIES).toHaveLength(Object.keys(CITY_REGION).length);
    expect([...CITIES].sort((a, b) => a.localeCompare(b, 'es'))).toEqual([...CITIES]);
  });
});

describe('canonicalCity and regionForCity', () => {
  it('ignores accents, case and surrounding spaces', () => {
    expect(canonicalCity('medellin')).toBe('Medellín');
    expect(canonicalCity('  BOGOTA ')).toBe('Bogotá');
    expect(canonicalCity('san andres')).toBe('San Andrés');
  });

  it('knows the region of a city', () => {
    expect(regionForCity('medellin')).toBe('Antioquia');
    expect(regionForCity('Bogotá')).toBe('Bogotá D. C.');
    expect(regionForCity('Leticia')).toBe('Amazonas');
  });

  it('says nothing about a city it does not know', () => {
    expect(canonicalCity('Atlantis')).toBeNull();
    expect(regionForCity('Atlantis')).toBeNull();
    expect(regionForCity('')).toBeNull();
  });
});
