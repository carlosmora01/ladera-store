import { describe, expect, it } from '@jest/globals';

import { validateStockLines } from '../../../../src/modules/catalog/domain/stock-line.value-object.js';
import { GEISHA, SIDRA } from '../catalog.fixtures.js';

describe('validateStockLines', () => {
  it('accepts positive whole quantities of distinct products', () => {
    const lines = [
      { productId: GEISHA, quantity: 2 },
      { productId: SIDRA, quantity: 5 },
    ];

    expect(validateStockLines(lines)).toEqual({ ok: true, value: lines });
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects the quantity %p', (quantity) => {
    expect(validateStockLines([{ productId: GEISHA, quantity }])).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: 'INVALID_STOCK_LINE',
        kind: 'validation',
        details: { productId: GEISHA },
      }),
    });
  });

  it('rejects an empty product id', () => {
    expect(validateStockLines([{ productId: '', quantity: 1 }])).toMatchObject({
      ok: false,
      error: { code: 'INVALID_STOCK_LINE' },
    });
  });

  it('rejects the same product twice', () => {
    expect(
      validateStockLines([
        { productId: GEISHA, quantity: 1 },
        { productId: GEISHA, quantity: 2 },
      ]),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_STOCK_LINE', details: { productId: GEISHA } } });
  });
});
