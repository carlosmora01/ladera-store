import { describe, expect, it } from '@jest/globals';

import { InMemoryProductRepository } from '../../../../../src/modules/catalog/adapters/out/persistence/in-memory-product.repository.js';
import { ReserveStock } from '../../../../../src/modules/catalog/application/use-cases/reserve-stock.use-case.js';
import { InMemoryUnitOfWork } from '../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { aProduct, GEISHA } from '../../catalog.fixtures.js';

async function setUp() {
  const repository = new InMemoryProductRepository();
  await repository.seed([aProduct({ stock: 3 })]);
  return { repository, reserveStock: new ReserveStock(repository), unitOfWork: new InMemoryUnitOfWork() };
}

describe('ReserveStock', () => {
  it('stages the reservation, which takes the stock on commit', async () => {
    const { repository, reserveStock, unitOfWork } = await setUp();
    const batch = unitOfWork.begin();

    expect(reserveStock.execute(batch, [{ productId: GEISHA, quantity: 2 }])).toEqual({
      ok: true,
      value: undefined,
    });
    expect((await repository.findById(GEISHA))?.stock).toBe(3);
    await batch.commit();
    expect((await repository.findById(GEISHA))?.stock).toBe(1);
  });

  it('ReserveStock rejects a non-positive quantity', async () => {
    const { repository, reserveStock, unitOfWork } = await setUp();
    const batch = unitOfWork.begin();

    const result = reserveStock.execute(batch, [{ productId: GEISHA, quantity: 0 }]);

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_STOCK_LINE', kind: 'validation' } });
    await batch.commit();
    expect((await repository.findById(GEISHA))?.stock).toBe(3);
  });
});
