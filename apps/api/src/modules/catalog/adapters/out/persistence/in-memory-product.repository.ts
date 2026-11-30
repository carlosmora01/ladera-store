import { asInMemoryBatch } from '../../../../../shared/adapters/out/in-memory-write-batch.cast.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import type { ProductRepository } from '../../../application/ports/product-repository.port.js';
import { Product } from '../../../domain/product.entity.js';
import type { ProductSnapshot } from '../../../domain/product.types.js';
import type { StockLine } from '../../../domain/stock-line.types.js';
import { productKey, stockTag } from './catalog.keys.js';
import { toProduct, toProductItem } from './product.item-mapper.js';

/** Los mismos ítems que DynamoDB, en un `Map` por id de café. */
export class InMemoryProductRepository implements ProductRepository {
  constructor(private readonly items: Map<string, Item> = new Map()) {}

  list(): Promise<Product[]> {
    return Promise.resolve([...this.items.values()].map(toProduct));
  }

  findById(id: string): Promise<Product | null> {
    const item = this.items.get(id);
    return Promise.resolve(item === undefined ? null : toProduct(item));
  }

  findByIds(ids: readonly string[]): Promise<Product[]> {
    const found = [...new Set(ids)].flatMap((id) => {
      const item = this.items.get(id);
      return item === undefined ? [] : [toProduct(item)];
    });
    return Promise.resolve(found);
  }

  stageReservation(batch: WriteBatch, lines: readonly StockLine[]): void {
    const inMemory = asInMemoryBatch(batch);
    for (const { productId, quantity } of lines) {
      inMemory.stage({
        key: productKey(productId),
        tag: stockTag(productId),
        check: () => {
          const current = this.items.get(productId);
          if (current === undefined) return null;
          return toProduct(current).stock >= quantity ? 'ok' : { ...current };
        },
        apply: () => {
          this.changeStock(productId, -quantity);
        },
      });
    }
  }

  stageRelease(batch: WriteBatch, lines: readonly StockLine[]): void {
    const inMemory = asInMemoryBatch(batch);
    for (const { productId, quantity } of lines) {
      inMemory.stage({
        key: productKey(productId),
        tag: stockTag(productId),
        check: () => (this.items.has(productId) ? 'ok' : null),
        apply: () => {
          this.changeStock(productId, quantity);
        },
      });
    }
  }

  seed(products: readonly ProductSnapshot[]): Promise<number> {
    let created = 0;
    for (const product of products) {
      if (this.items.has(product.id)) continue;
      this.store(Product.restore(product).toSnapshot());
      created += 1;
    }
    return Promise.resolve(created);
  }

  restock(products: readonly ProductSnapshot[]): Promise<number> {
    for (const product of products) {
      // Como `if_not_exists`: la versión guardada, sin validar el resto del ítem.
      const stored = this.items.get(product.id)?.version;
      const version = (typeof stored === 'number' ? stored : 0) + 1;
      this.store({ ...Product.restore(product).toSnapshot(), version });
    }
    return Promise.resolve(products.length);
  }

  private changeStock(productId: string, delta: number): void {
    const current = this.items.get(productId);
    if (current === undefined) return;
    const { stock, version } = toProduct(current).toSnapshot();
    this.items.set(productId, {
      ...current,
      [TABLE.entityType]: ENTITY_TYPES.product,
      stock: stock + delta,
      version: version + 1,
    });
  }

  private store(snapshot: ProductSnapshot): void {
    this.items.set(snapshot.id, structuredClone(toProductItem(snapshot)));
  }
}
