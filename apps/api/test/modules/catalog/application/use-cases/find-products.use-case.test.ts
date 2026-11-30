import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { FindProducts } from '../../../../../src/modules/catalog/application/use-cases/find-products.use-case.js';
import { aProduct, GEISHA, SIDRA } from '../../catalog.fixtures.js';

describe('FindProducts', () => {
  it('answers the views of the products that exist, ignoring unknown ids', async () => {
    const repository = new InMemoryProductRepository();
    await repository.seed([aProduct({ id: GEISHA }), aProduct({ id: SIDRA, stock: 12 })]);

    const result = await new FindProducts(repository).execute({ productIds: [SIDRA, 'nope', GEISHA] });

    expect(result.ok && result.value.map(({ id, stock }) => ({ id, stock }))).toEqual([
      { id: SIDRA, stock: 12 },
      { id: GEISHA, stock: 3 },
    ]);
  });
});
