import { describe, expect, it } from '@jest/globals';

import { Product } from '../../../../src/modules/catalog/domain/product.entity.js';
import { aProduct } from '../catalog.fixtures.js';

describe('Product', () => {
  it('canSupply is true up to the stock and false beyond', () => {
    const product = Product.restore(aProduct({ stock: 3 }));

    expect(product.canSupply(1)).toBe(true);
    expect(product.canSupply(3)).toBe(true);
    expect(product.canSupply(4)).toBe(false);
  });

  it('canSupply is false for a quantity that is not a positive whole number', () => {
    const product = Product.restore(aProduct({ stock: 3 }));

    expect(product.canSupply(0)).toBe(false);
    expect(product.canSupply(-1)).toBe(false);
    expect(product.canSupply(1.5)).toBe(false);
  });

  it('exposes its price as Money', () => {
    expect(Product.restore(aProduct({ priceInCents: 9_600_000 })).price.amountInCents).toBe(9_600_000);
  });

  it('keeps its own copy of the snapshot', () => {
    const snapshot = aProduct({ notes: ['Miel'] });
    const product = Product.restore(snapshot);
    (snapshot.notes as string[]).push('changed outside');
    (product.toSnapshot().notes as string[]).push('changed through a snapshot');

    expect(product.toSnapshot().notes).toEqual(['Miel']);
  });

  it('carries its photo as a /products/<name>.webp path', () => {
    expect(Product.restore(aProduct()).toSnapshot().image).toBe('/products/geisha-narino.webp');
  });

  it.each([
    'products/geisha-narino.webp',
    '/products/geisha-narino.png',
    '/products/Geisha.webp',
    '/products/../secret.webp',
    '/products/sub/geisha.webp',
    'https://cdn.example.test/products/geisha.webp',
    '',
  ])('refuses the photo path %p', (image) => {
    expect(() => Product.restore(aProduct({ image }))).toThrow(RangeError);
  });

  it('refuses a stock that is not a non-negative whole number', () => {
    expect(() => Product.restore(aProduct({ stock: -1 }))).toThrow(RangeError);
    expect(() => Product.restore(aProduct({ stock: 2.5 }))).toThrow(RangeError);
  });
});
