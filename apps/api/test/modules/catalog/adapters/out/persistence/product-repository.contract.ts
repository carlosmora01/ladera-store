import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { CATALOG_SEED } from '../../../../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import { toProductItem } from '../../../../../../src/modules/catalog/adapters/out/persistence/product.item-mapper.js';
import type { ProductRepository } from '../../../../../../src/modules/catalog/application/ports/product-repository.port.js';
import type { StockLine } from '../../../../../../src/modules/catalog/domain/stock-line.types.js';
import type { UnitOfWork } from '../../../../../../src/shared/application/ports/unit-of-work.port.js';
import type { Item } from '../../../../../../src/shared/infrastructure/dynamodb/table.types.js';
import { TABLE_HOOK_TIMEOUT_MS } from '../../../../../support/dynamo-table.js';
import { aProduct, CATURRA, GEISHA, SIDRA } from '../../../catalog.fixtures.js';

// En memoria la lectura lanza; en DynamoDB rechaza la promesa: así las dos se comparan igual.
const read = <T>(query: () => Promise<T>): Promise<T> => Promise.resolve().then(query);

/** Un repositorio vacío y la unidad de trabajo con la que se confirman sus escrituras. */
export interface ProductRepositoryFixture {
  readonly repository: ProductRepository;
  readonly unitOfWork: UnitOfWork;
  /** El ítem guardado de un café, tal como lo ve el almacén. */
  readItem(productId: string): Promise<Item | undefined>;
  /** Guarda un ítem crudo, sin pasar por el repositorio. */
  putItem(item: Item): Promise<void>;
  dispose?(): Promise<void>;
}

/** La misma batería contra cada implementación de `ProductRepository`. */
export function describeProductRepositoryContract(
  name: string,
  factory: () => Promise<ProductRepositoryFixture>,
): void {
  describe(`${name} (product repository contract)`, () => {
    let fixture: ProductRepositoryFixture;
    let repository: ProductRepository;

    beforeEach(async () => {
      fixture = await factory();
      repository = fixture.repository;
    }, TABLE_HOOK_TIMEOUT_MS);

    afterEach(async () => {
      await fixture.dispose?.();
    }, TABLE_HOOK_TIMEOUT_MS);

    const stockOf = async (productId: string): Promise<number | undefined> =>
      (await repository.findById(productId))?.stock;

    const commit = (stage: 'reservation' | 'release', lines: readonly StockLine[]) => {
      const batch = fixture.unitOfWork.begin();
      if (stage === 'reservation') repository.stageReservation(batch, lines);
      else repository.stageRelease(batch, lines);
      return batch.commit();
    };

    it('seed creates the six products once and never overwrites', async () => {
      expect(await repository.seed(CATALOG_SEED)).toBe(6);
      await commit('reservation', [{ productId: GEISHA, quantity: 2 }]);

      expect(await repository.seed(CATALOG_SEED)).toBe(0);
      expect(await stockOf(GEISHA)).toBe(1);
      expect((await repository.list()).map((product) => product.id).sort()).toEqual(
        CATALOG_SEED.map((product) => product.id).sort(),
      );
    });

    it('restock overwrites stock and data', async () => {
      await repository.seed(CATALOG_SEED);
      await commit('reservation', [{ productId: GEISHA, quantity: 3 }]);
      const before = await repository.findById(GEISHA);
      const changed = CATALOG_SEED.map((product) =>
        product.id === GEISHA ? { ...product, name: 'Geisha (new lot)', stock: 30, lot: '03' } : product,
      );

      expect(await repository.restock(changed)).toBe(6);

      const after = (await repository.findById(GEISHA))?.toSnapshot();
      expect(after).toMatchObject({ name: 'Geisha (new lot)', stock: 30, lot: '03' });
      expect(after?.version).toBeGreaterThan(before?.toSnapshot().version ?? Number.POSITIVE_INFINITY);
      expect(await stockOf(SIDRA)).toBe(12);
    });

    it('restock creates a product that does not exist yet', async () => {
      expect(await repository.restock(CATALOG_SEED.slice(0, 1))).toBe(1);

      expect((await repository.list()).map((product) => product.toSnapshot())).toEqual([CATALOG_SEED[0]]);
    });

    it('findById answers the product as it was stored, or null', async () => {
      await repository.seed(CATALOG_SEED);

      expect((await repository.findById(GEISHA))?.toSnapshot()).toEqual(
        CATALOG_SEED.find((product) => product.id === GEISHA),
      );
      expect(await repository.findById('nope')).toBeNull();
    });

    it('findByIds ignores unknown ids', async () => {
      await repository.seed(CATALOG_SEED);

      const found = await repository.findByIds([SIDRA, 'nope', GEISHA, SIDRA]);

      expect(found.map((product) => product.id).sort()).toEqual([GEISHA, SIDRA]);
    });

    it('findByIds looks up more than 100 ids', async () => {
      await repository.seed(CATALOG_SEED);
      const unknown = Array.from({ length: 150 }, (_, index) => `unknown-${String(index)}`);

      const found = await repository.findByIds([...unknown, GEISHA, ...unknown.slice(0, 10), CATURRA]);

      expect(found.map((product) => product.id).sort()).toEqual([CATURRA, GEISHA]);
      expect(await repository.findByIds([])).toEqual([]);
    });

    it('a staged reservation decrements stock on commit', async () => {
      await repository.seed(CATALOG_SEED);

      const result = await commit('reservation', [
        { productId: GEISHA, quantity: 3 },
        { productId: SIDRA, quantity: 2 },
      ]);

      expect(result).toEqual({ ok: true, value: undefined });
      expect(await stockOf(GEISHA)).toBe(0);
      expect(await stockOf(SIDRA)).toBe(10);
    });

    it('a reservation beyond stock fails with tag stock:<id> and the current stock', async () => {
      await repository.seed(CATALOG_SEED);

      const result = await commit('reservation', [
        { productId: SIDRA, quantity: 2 },
        { productId: GEISHA, quantity: 4 },
        { productId: CATURRA, quantity: 1 },
      ]);

      expect(result).toEqual({
        ok: false,
        error: {
          conflicts: [
            { tag: `stock:${GEISHA}`, current: expect.objectContaining({ stock: 3 }) },
            { tag: `stock:${CATURRA}`, current: expect.objectContaining({ stock: 0 }) },
          ],
        },
      });
      expect(await stockOf(SIDRA)).toBe(12);
    });

    it('a reservation of an unknown product fails with its tag and no current item', async () => {
      expect(await commit('reservation', [{ productId: 'nope', quantity: 1 }])).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'stock:nope', current: null }] },
      });
    });

    it('release increments stock', async () => {
      await repository.seed(CATALOG_SEED);

      expect(await commit('release', [{ productId: CATURRA, quantity: 2 }])).toEqual({
        ok: true,
        value: undefined,
      });
      expect(await stockOf(CATURRA)).toBe(2);
    });

    it('every write leaves entityType Product on the item', async () => {
      await repository.seed(CATALOG_SEED);
      await commit('reservation', [{ productId: GEISHA, quantity: 1 }]);
      await commit('release', [{ productId: SIDRA, quantity: 1 }]);
      await repository.restock(CATALOG_SEED.slice(0, 1));

      for (const { id } of CATALOG_SEED)
        expect(await fixture.readItem(id)).toMatchObject({ PK: 'PRODUCT', SK: id, entityType: 'Product' });
    });

    it('restock gives entityType to a product stored without it', async () => {
      const untyped = Object.entries(toProductItem(aProduct())).filter(([name]) => name !== 'entityType');
      await fixture.putItem(Object.fromEntries(untyped));
      await expect(read(() => repository.findById(GEISHA))).rejects.toThrow('entityType');

      await repository.restock([aProduct()]);

      expect(await fixture.readItem(GEISHA)).toMatchObject({ entityType: 'Product' });
      expect((await repository.findById(GEISHA))?.toSnapshot()).toMatchObject({ version: 2 });
    });

    it('a read refuses an item with a wrong entity type', async () => {
      await fixture.putItem({ ...toProductItem(aProduct()), entityType: 'Transaction' });

      await expect(read(() => repository.findById(GEISHA))).rejects.toThrow('entityType');
      await expect(read(() => repository.list())).rejects.toThrow('entityType');
    });

    it('a release of an unknown product fails with its tag and creates nothing', async () => {
      expect(await commit('release', [{ productId: 'nope', quantity: 1 }])).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'stock:nope', current: null }] },
      });
      expect(await repository.findById('nope')).toBeNull();
    });
  });
}
