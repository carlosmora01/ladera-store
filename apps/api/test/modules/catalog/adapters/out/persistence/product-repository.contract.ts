import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { CATALOG_SEED } from '../../../../../../src/modules/catalog/adapters/out/persistence/catalog.seed.js';
import type { ProductRepository } from '../../../../../../src/modules/catalog/application/ports/product-repository.port.js';
import type { StockLine } from '../../../../../../src/modules/catalog/domain/stock-line.value-object.js';
import type { UnitOfWork } from '../../../../../../src/shared/application/ports/unit-of-work.port.js';
import { TABLE_HOOK_TIMEOUT_MS } from '../../../../../support/dynamo-table.js';
import { CATURRA, GEISHA, SIDRA } from '../../../catalog.fixtures.js';

/** Un repositorio vacío y la unidad de trabajo con la que se confirman sus escrituras. */
export interface ProductRepositoryFixture {
  readonly repository: ProductRepository;
  readonly unitOfWork: UnitOfWork;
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

    it('a release of an unknown product fails with its tag and creates nothing', async () => {
      expect(await commit('release', [{ productId: 'nope', quantity: 1 }])).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'stock:nope', current: null }] },
      });
      expect(await repository.findById('nope')).toBeNull();
    });
  });
}
