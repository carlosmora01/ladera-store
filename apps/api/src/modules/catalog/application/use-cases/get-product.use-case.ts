import { AsyncResult, err, ok } from '../../../../shared/domain/result.js';
import { productNotFound, type ProductNotFound } from '../../domain/catalog.errors.js';
import type { ProductRepository } from '../ports/product-repository.port.js';
import { toProductView } from '../views/product-view.mapper.js';
import type { ProductView } from '../views/product.view.js';

export class GetProduct {
  constructor(private readonly products: ProductRepository) {}

  execute({ productId }: { productId: string }): AsyncResult<ProductView, ProductNotFound> {
    return AsyncResult.ok(undefined).andThen(async () => {
      const product = await this.products.findById(productId);
      return product === null ? err(productNotFound(productId)) : ok(toProductView(product));
    });
  }
}
