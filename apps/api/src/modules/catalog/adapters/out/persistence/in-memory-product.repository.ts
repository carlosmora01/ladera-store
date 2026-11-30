import { asInMemoryBatch } from '../../../../../shared/adapters/out/in-memory-write-batch.cast.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import type { ProductRepository } from '../../../application/ports/product-repository.port.js';
import { Product } from '../../../domain/product.entity.js';
import type { ProductSnapshot } from '../../../domain/product.types.js';
import type { StockLine } from '../../../domain/stock-line.types.js';
import { productKey, stockTag } from './catalog.keys.js';

export class InMemoryProductRepository implements ProductRepository {
  private readonly products = new Map<string, ProductSnapshot>();

  list(): Promise<Product[]> {
    return Promise.resolve([...this.products.values()].map((snapshot) => Product.restore(snapshot)));
  }

  findById(id: string): Promise<Product | null> {
    const snapshot = this.products.get(id);
    return Promise.resolve(snapshot === undefined ? null : Product.restore(snapshot));
  }

  findByIds(ids: readonly string[]): Promise<Product[]> {
    const found = [...new Set(ids)].flatMap((id) => {
      const snapshot = this.products.get(id);
      return snapshot === undefined ? [] : [Product.restore(snapshot)];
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
          const current = this.products.get(productId);
          if (current === undefined) return null;
          return current.stock >= quantity ? 'ok' : { ...current };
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
        check: () => (this.products.has(productId) ? 'ok' : null),
        apply: () => {
          this.changeStock(productId, quantity);
        },
      });
    }
  }

  seed(products: readonly ProductSnapshot[]): Promise<number> {
    let created = 0;
    for (const product of products) {
      if (this.products.has(product.id)) continue;
      this.products.set(product.id, Product.restore(product).toSnapshot());
      created += 1;
    }
    return Promise.resolve(created);
  }

  restock(products: readonly ProductSnapshot[]): Promise<number> {
    for (const product of products) {
      const version = (this.products.get(product.id)?.version ?? 0) + 1;
      this.products.set(product.id, { ...Product.restore(product).toSnapshot(), version });
    }
    return Promise.resolve(products.length);
  }

  private changeStock(productId: string, delta: number): void {
    const current = this.products.get(productId);
    if (current === undefined) return;
    this.products.set(productId, { ...current, stock: current.stock + delta, version: current.version + 1 });
  }
}
