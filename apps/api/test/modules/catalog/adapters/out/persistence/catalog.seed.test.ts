import { describe, expect, it } from '@jest/globals';

import { CATALOG_SEED } from '../../../../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import { Product } from '../../../../../../src/modules/catalog/domain/product.entity.js';

describe('CATALOG_SEED', () => {
  it('has the six coffees of the approved mockup, with stock, price in cents and lot', () => {
    expect(
      CATALOG_SEED.map(({ id, stock, priceInCents, lot, lotSize }) => ({
        id,
        stock,
        priceInCents,
        lot,
        lotSize,
      })),
    ).toEqual([
      { id: 'pink-bourbon-huila', stock: 24, priceInCents: 6_800_000, lot: '07', lotSize: 60 },
      { id: 'geisha-narino', stock: 3, priceInCents: 9_600_000, lot: '02', lotSize: 30 },
      { id: 'castillo-honey-tolima', stock: 41, priceInCents: 5_200_000, lot: '11', lotSize: 80 },
      { id: 'caturra-natural-cauca', stock: 0, priceInCents: 6_100_000, lot: '04', lotSize: 40 },
      { id: 'tipica-sierra-nevada', stock: 57, priceInCents: 4_800_000, lot: '09', lotSize: 100 },
      { id: 'sidra-antioquia', stock: 12, priceInCents: 8_400_000, lot: '05', lotSize: 40 },
    ]);
  });

  it('marks only Sidra as a new lot, every bag weighs 340 g and starts at version 1', () => {
    expect(CATALOG_SEED.filter((product) => product.isNewLot).map((product) => product.id)).toEqual([
      'sidra-antioquia',
    ]);
    expect(new Set(CATALOG_SEED.map((product) => product.presentationGrams))).toEqual(new Set([340]));
    expect(new Set(CATALOG_SEED.map((product) => product.version))).toEqual(new Set([1]));
  });

  it('gives each coffee its own photo, named after its id', () => {
    for (const product of CATALOG_SEED) expect(product.image).toBe(`/products/${product.id}.webp`);
  });

  it('keeps the altitude as meters and every product valid for the domain', () => {
    expect(CATALOG_SEED.map((product) => product.altitudeMeters)).toEqual([
      1_750, 2_100, 1_850, 1_900, 1_400, 2_000,
    ]);
    for (const snapshot of CATALOG_SEED) expect(Product.restore(snapshot).toSnapshot()).toEqual(snapshot);
  });
});
