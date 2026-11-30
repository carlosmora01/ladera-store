import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { ReleaseStock } from '../../../../../src/modules/catalog/application/use-cases/release-stock.use-case.js';
import { InMemoryUnitOfWork } from '../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { aProduct, GEISHA } from '../../catalog.fixtures.js';

async function setUp() {
  const repository = new InMemoryProductRepository();
  await repository.seed([aProduct({ stock: 1 })]);
  return { repository, releaseStock: new ReleaseStock(repository), unitOfWork: new InMemoryUnitOfWork() };
}

describe('ReleaseStock', () => {
  it('stages the release, which gives the stock back on commit', async () => {
    const { repository, releaseStock, unitOfWork } = await setUp();
    const batch = unitOfWork.begin();

    expect(releaseStock.execute(batch, [{ productId: GEISHA, quantity: 2 }])).toEqual({
      ok: true,
      value: undefined,
    });
    await batch.commit();
    expect((await repository.findById(GEISHA))?.stock).toBe(3);
  });

  it('rejects a non-positive quantity and stages nothing', async () => {
    const { repository, releaseStock, unitOfWork } = await setUp();
    const batch = unitOfWork.begin();

    const result = releaseStock.execute(batch, [{ productId: GEISHA, quantity: -2 }]);

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_STOCK_LINE' } });
    await batch.commit();
    expect((await repository.findById(GEISHA))?.stock).toBe(1);
  });
});
