import { describe, expect, it } from '@jest/globals';

import {
  toProduct,
  toProductItem,
} from '../../../../../../src/modules/catalog/adapters/out/persistence/product.item-mapper.js';
import { Product } from '../../../../../../src/modules/catalog/domain/product.entity.js';
import { aProduct, GEISHA } from '../../../catalog.fixtures.js';

describe('product item mapper', () => {
  it('stores a product in the PRODUCT partition with its id as sort key', () => {
    const { id, ...data } = aProduct();

    expect(toProductItem(Product.restore(aProduct()).toSnapshot())).toEqual({
      PK: 'PRODUCT',
      SK: id,
      entityType: 'Product',
      ...data,
    });
  });

  it('reads back the same product', () => {
    const snapshot = aProduct({ isNewLot: true, process: 'Anaeróbico' });

    expect(toProduct(toProductItem(snapshot)).toSnapshot()).toEqual(snapshot);
  });

  it.each([
    ['a missing attribute', { stock: undefined }],
    ['an unknown process', { process: 'Fermented' }],
    ['a negative stock', { stock: -1 }],
    ['a price with decimals', { priceInCents: 10.5 }],
    ['no photo', { image: undefined }],
    ['a photo outside /products', { image: 'https://cdn.example.test/geisha.webp' }],
  ])('refuses an item with %s, naming the attribute', (_case, change) => {
    const item = { ...toProductItem(aProduct()), ...change };

    expect(() => toProduct(item)).toThrow(/Invalid product item .*(stock|process|priceInCents|image)/);
  });

  it('stores the photo path and nothing about pouch colours', () => {
    const item = toProductItem(aProduct());

    expect(item).toMatchObject({ image: '/products/geisha-narino.webp' });
    expect(item).not.toHaveProperty('palette');
  });

  it.each([
    ['another entity type', { entityType: 'Transaction' }],
    ['no entity type', { entityType: undefined }],
  ])('refuses an item with %s', (_case, change) => {
    expect(() => toProduct({ ...toProductItem(aProduct()), ...change })).toThrow(
      /Invalid product item .*entityType/,
    );
  });

  it('refuses an item from another partition', () => {
    expect(() => toProduct({ ...toProductItem(aProduct()), PK: `TRANSACTION#${GEISHA}` })).toThrow('PK');
  });
});
