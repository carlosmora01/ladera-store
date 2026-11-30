import { AsyncResult } from '../../../../shared/domain/result.js';
import type { ProductSnapshot } from '../../domain/product.entity.js';
import type { ProductRepository } from '../ports/product-repository.port.js';

/** Devuelve cada café a los datos y el stock de la semilla. */
export class RestockCatalog {
  constructor(
    private readonly products: ProductRepository,
    private readonly seed: readonly ProductSnapshot[],
  ) {}

  execute(): AsyncResult<{ restocked: number }, never> {
    return AsyncResult.ok(undefined).map(async () => ({ restocked: await this.products.restock(this.seed) }));
  }
}
