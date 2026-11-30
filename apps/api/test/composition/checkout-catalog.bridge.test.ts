import { describe, expect, it } from '@jest/globals';

import { productCatalogOver, stockReservationsOver } from '../../src/composition/checkout-catalog.bridge.js';
import {
  buildCatalogUseCases,
  createInMemoryCatalogAdapters,
} from '../../src/modules/catalog/catalog.wiring.js';
import { InMemoryUnitOfWork } from '../../src/shared/adapters/out/in-memory.unit-of-work.js';

async function seededCatalog() {
  const catalog = buildCatalogUseCases(createInMemoryCatalogAdapters());
  await catalog.seedCatalog.execute();
  return catalog;
}

const stockOf = async (catalog: Awaited<ReturnType<typeof seededCatalog>>, id: string) => {
  const found = await catalog.getProduct.execute({ productId: id });
  return found.ok ? found.value.stock : undefined;
};

describe('productCatalogOver', () => {
  it('gives checkout the id, name, price and stock of each coffee that exists', async () => {
    const catalog = productCatalogOver(await seededCatalog());

    const items = await catalog.findByIds(['geisha-narino', 'unknown-coffee']);

    expect(items).toEqual([
      { productId: 'geisha-narino', name: 'Geisha', priceInCents: 9_600_000, stock: 3 },
    ]);
  });
});

describe('stockReservationsOver', () => {
  it('reserves and releases stock through the batch of the unit of work', async () => {
    const catalog = await seededCatalog();
    const reservations = stockReservationsOver(catalog);
    const unitOfWork = new InMemoryUnitOfWork();

    const reserve = unitOfWork.begin();
    reservations.stageReserve(reserve, [{ productId: 'geisha-narino', quantity: 2 }]);
    expect((await reserve.commit()).ok).toBe(true);
    expect(await stockOf(catalog, 'geisha-narino')).toBe(1);

    const release = unitOfWork.begin();
    reservations.stageRelease(release, [{ productId: 'geisha-narino', quantity: 2 }]);
    expect((await release.commit()).ok).toBe(true);
    expect(await stockOf(catalog, 'geisha-narino')).toBe(3);
  });

  it('reports the shortage as a conflict tagged with the coffee and its current stock', async () => {
    const catalog = await seededCatalog();
    const batch = new InMemoryUnitOfWork().begin();

    stockReservationsOver(catalog).stageReserve(batch, [{ productId: 'geisha-narino', quantity: 5 }]);

    expect(await batch.commit()).toEqual({
      ok: false,
      error: { conflicts: [{ tag: 'stock:geisha-narino', current: expect.objectContaining({ stock: 3 }) }] },
    });
  });

  it('throws when the catalog refuses the lines: checkout built them, so a rule was broken', async () => {
    const reservations = stockReservationsOver(await seededCatalog());
    const batch = new InMemoryUnitOfWork().begin();

    expect(() => {
      reservations.stageReserve(batch, [{ productId: 'geisha-narino', quantity: 0 }]);
    }).toThrow('INVALID_STOCK_LINE');
    expect(() => {
      reservations.stageRelease(batch, [{ productId: 'geisha-narino', quantity: -1 }]);
    }).toThrow('INVALID_STOCK_LINE');
  });
});
