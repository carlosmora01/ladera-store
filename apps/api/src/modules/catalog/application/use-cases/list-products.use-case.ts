import { AsyncResult } from '../../../../shared/domain/result.js';
import type { Product } from '../../domain/product.entity.js';
import type { ProductRepository } from '../ports/product-repository.port.js';
import { toProductView, type ProductView } from '../views/product.view.js';

// Por punto de código, como DynamoDB ordena la llave de ordenamiento.
const byId = (a: Product, b: Product): number => (a.id < b.id ? -1 : Number(a.id > b.id));

export class ListProducts {
  constructor(private readonly products: ProductRepository) {}

  execute(): AsyncResult<ProductView[], never> {
    return AsyncResult.ok(undefined).map(async () =>
      (await this.products.list()).sort(byId).map(toProductView),
    );
  }
}
