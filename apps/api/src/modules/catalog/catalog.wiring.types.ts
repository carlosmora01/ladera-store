import type { ProductRepository } from './application/ports/product-repository.port.js';
import type { FindProducts } from './application/use-cases/find-products.use-case.js';
import type { GetProduct } from './application/use-cases/get-product.use-case.js';
import type { ListProducts } from './application/use-cases/list-products.use-case.js';
import type { ReleaseStock } from './application/use-cases/release-stock.use-case.js';
import type { ReserveStock } from './application/use-cases/reserve-stock.use-case.js';
import type { RestockCatalog } from './application/use-cases/restock-catalog.use-case.js';
import type { SeedCatalog } from './application/use-cases/seed-catalog.use-case.js';

export interface CatalogAdapters {
  readonly productRepository: ProductRepository;
}

export interface CatalogUseCases {
  readonly listProducts: ListProducts;
  readonly getProduct: GetProduct;
  readonly findProducts: FindProducts;
  readonly reserveStock: ReserveStock;
  readonly releaseStock: ReleaseStock;
  readonly restockCatalog: RestockCatalog;
  readonly seedCatalog: SeedCatalog;
}
