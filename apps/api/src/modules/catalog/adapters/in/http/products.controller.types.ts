import type { GetProduct } from '../../../application/use-cases/get-product.use-case.js';
import type { ListProducts } from '../../../application/use-cases/list-products.use-case.js';

/** Los casos de uso del catálogo que usa este controlador. */
export interface ProductsUseCases {
  readonly listProducts: ListProducts;
  readonly getProduct: GetProduct;
}
