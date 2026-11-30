import { AsyncResult } from '../../../../shared/domain/result.js';
import { compareProductsById } from '../../domain/product.ordering.js';
import type { ProductRepository } from '../ports/product-repository.port.js';
import { toProductView } from '../views/product-view.mapper.js';
import type { ProductView } from '../views/product.view.js';

export class ListProducts {
  constructor(private readonly products: ProductRepository) {}

  execute(): AsyncResult<ProductView[], never> {
    return AsyncResult.ok(undefined).map(async () =>
      (await this.products.list()).sort(compareProductsById).map(toProductView),
    );
  }
}
