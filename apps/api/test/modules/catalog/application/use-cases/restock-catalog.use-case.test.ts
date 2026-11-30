import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { RestockCatalog } from '../../../../../src/modules/catalog/application/use-cases/restock-catalog.use-case.js';
import { ReserveStock } from '../../../../../src/modules/catalog/application/use-cases/reserve-stock.use-case.js';
import { InMemoryUnitOfWork } from '../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { aProduct, GEISHA, SIDRA } from '../../catalog.fixtures.js';

describe('RestockCatalog', () => {
  it('RestockCatalog brings stock back to the seed', async () => {
    const seed = [aProduct({ id: GEISHA, stock: 3 }), aProduct({ id: SIDRA, stock: 12 })];
    const repository = new InMemoryProductRepository();
    await repository.seed(seed);
    const batch = new InMemoryUnitOfWork().begin();
    new ReserveStock(repository).execute(batch, [
      { productId: GEISHA, quantity: 3 },
      { productId: SIDRA, quantity: 5 },
    ]);
    await batch.commit();

    const result = await new RestockCatalog(repository, seed).execute();

    expect(result).toEqual({ ok: true, value: { restocked: 2 } });
    expect((await repository.findById(GEISHA))?.stock).toBe(3);
    expect((await repository.findById(SIDRA))?.stock).toBe(12);
  });
});
