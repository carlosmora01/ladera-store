import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import { CATALOG_SEED } from './adapters/out/persistence/catalog.seed.js';
import { DynamoProductRepository } from './adapters/out/persistence/dynamo-product.repository.js';
import { InMemoryProductRepository } from './adapters/out/persistence/in-memory-product.repository.js';
import type { ProductRepository } from './application/ports/product-repository.port.js';
import { FindProducts } from './application/use-cases/find-products.use-case.js';
import { GetProduct } from './application/use-cases/get-product.use-case.js';
import { ListProducts } from './application/use-cases/list-products.use-case.js';
import { ReleaseStock } from './application/use-cases/release-stock.use-case.js';
import { ReserveStock } from './application/use-cases/reserve-stock.use-case.js';
import { RestockCatalog } from './application/use-cases/restock-catalog.use-case.js';
import { SeedCatalog } from './application/use-cases/seed-catalog.use-case.js';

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

export function buildCatalogUseCases(deps: CatalogAdapters): CatalogUseCases {
  const { productRepository } = deps;
  return {
    listProducts: new ListProducts(productRepository),
    getProduct: new GetProduct(productRepository),
    findProducts: new FindProducts(productRepository),
    reserveStock: new ReserveStock(productRepository),
    releaseStock: new ReleaseStock(productRepository),
    restockCatalog: new RestockCatalog(productRepository, CATALOG_SEED),
    seedCatalog: new SeedCatalog(productRepository, CATALOG_SEED),
  };
}

export function createInMemoryCatalogAdapters(): CatalogAdapters {
  return { productRepository: new InMemoryProductRepository() };
}

export function createDynamoCatalogAdapters(aws: {
  client: DynamoDBDocumentClient;
  tableName: string;
}): CatalogAdapters {
  return { productRepository: new DynamoProductRepository(aws.client, aws.tableName) };
}
