import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { SeedCatalog } from '../../../../../src/modules/catalog/application/use-cases/seed-catalog.use-case.js';
import { aProduct, GEISHA, SIDRA } from '../../catalog.fixtures.js';

describe('SeedCatalog', () => {
  it('SeedCatalog creates only what is missing', async () => {
    const repository = new InMemoryProductRepository();
    await repository.seed([aProduct({ id: GEISHA, stock: 1, name: 'Already here' })]);
    const seed = [aProduct({ id: GEISHA, stock: 3 }), aProduct({ id: SIDRA, stock: 12 })];

    const result = await new SeedCatalog(repository, seed).execute();

    expect(result).toEqual({ ok: true, value: { created: 1 } });
    expect((await repository.findById(GEISHA))?.toSnapshot()).toMatchObject({
      name: 'Already here',
      stock: 1,
    });
    expect((await repository.findById(SIDRA))?.stock).toBe(12);
    expect(await new SeedCatalog(repository, seed).execute()).toEqual({ ok: true, value: { created: 0 } });
  });
});
