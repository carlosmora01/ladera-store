import { AsyncResult } from '../../../../shared/domain/result.js';
import type { ProductRepository } from '../ports/product-repository.port.js';
import { toProductView } from '../views/product-view.mapper.js';
import type { ProductView } from '../views/product.view.js';

export class FindProducts {
  constructor(private readonly products: ProductRepository) {}

  /** Los que existen, en el orden pedido y sin repetir. */
  execute({ productIds }: { productIds: readonly string[] }): AsyncResult<ProductView[], never> {
    return AsyncResult.ok(undefined).map(async () => {
      const found = new Map(
        (await this.products.findByIds(productIds)).map((product) => [product.id, product]),
      );
      return [...new Set(productIds)].flatMap((id) => {
        const product = found.get(id);
        return product === undefined ? [] : [toProductView(product)];
      });
    });
  }
}
