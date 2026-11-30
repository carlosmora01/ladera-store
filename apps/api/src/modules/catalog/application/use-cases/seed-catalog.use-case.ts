import { AsyncResult } from '../../../../shared/domain/result.js';
import type { ProductSnapshot } from '../../domain/product.entity.js';
import type { ProductRepository } from '../ports/product-repository.port.js';

/** Crea los cafés de la semilla que falten, sin tocar los que ya existen. */
export class SeedCatalog {
  constructor(
    private readonly products: ProductRepository,
    private readonly seed: readonly ProductSnapshot[],
  ) {}

  execute(): AsyncResult<{ created: number }, never> {
    return AsyncResult.ok(undefined).map(async () => ({ created: await this.products.seed(this.seed) }));
  }
}
