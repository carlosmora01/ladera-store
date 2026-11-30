import { describe, expect, it } from '@jest/globals';

import {
  findProduct,
  formatAltitude,
  formatPresentation,
  MAX_BAGS_PER_COFFEE,
  MAX_COFFEES_PER_ORDER,
  PROCESSES,
} from '../../src/domain/catalog';
import { GEISHA, PINK_BOURBON } from '../support/product-fixtures';

describe('catalog', () => {
  it('finds a product by id and says nothing about an unknown one', () => {
    expect(findProduct([PINK_BOURBON, GEISHA], GEISHA.id)).toBe(GEISHA);
    expect(findProduct([PINK_BOURBON, GEISHA], 'gone-coffee')).toBeUndefined();
    expect(findProduct([], PINK_BOURBON.id)).toBeUndefined();
  });

  it('formats the altitude with a dot as thousands separator', () => {
    expect(formatAltitude(1750)).toBe('1.750 m');
    expect(formatAltitude(900)).toBe('900 m');
    expect(formatAltitude(2100)).toBe('2.100 m');
  });

  it('formats the presentation in grams', () => {
    expect(formatPresentation(340)).toBe('340 g');
    expect(formatPresentation(1000)).toBe('1.000 g');
  });

  it('keeps the limits and the processes of the store', () => {
    expect(MAX_BAGS_PER_COFFEE).toBe(5);
    expect(MAX_COFFEES_PER_ORDER).toBe(6);
    expect(PROCESSES).toEqual(['Lavado', 'Honey', 'Natural', 'Anaeróbico']);
  });
});
