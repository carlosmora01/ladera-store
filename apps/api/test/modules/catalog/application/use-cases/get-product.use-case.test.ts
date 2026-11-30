import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { GetProduct } from '../../../../../src/modules/catalog/application/use-cases/get-product.use-case.js';
import { aProduct, GEISHA } from '../../catalog.fixtures.js';

describe('GetProduct', () => {
  it('answers the product as a view', async () => {
    const repository = new InMemoryProductRepository();
    await repository.seed([aProduct()]);

    const result = await new GetProduct(repository).execute({ productId: GEISHA });

    expect(result).toMatchObject({ ok: true, value: { id: GEISHA, stock: 3 } });
  });

  it('GetProduct returns PRODUCT_NOT_FOUND for an unknown id', async () => {
    const result = await new GetProduct(new InMemoryProductRepository()).execute({ productId: 'nope' });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'PRODUCT_NOT_FOUND',
        kind: 'not_found',
        message: 'The coffee does not exist.',
        details: { productId: 'nope' },
      },
    });
  });
});
