import {
  buildCatalogUseCases,
  createDynamoCatalogAdapters,
  createInMemoryCatalogAdapters,
} from '../modules/catalog/catalog.wiring.js';
import {
  createDynamoCheckoutAdapters,
  createInMemoryCheckoutAdapters,
} from '../modules/checkout/checkout.wiring.js';
import { DynamoUnitOfWork } from '../shared/adapters/out/dynamo.unit-of-work.js';
import { InMemoryUnitOfWork } from '../shared/adapters/out/in-memory.unit-of-work.js';
import type { AppConfig } from '../shared/infrastructure/config/app-config.types.js';
import { createDocumentClient } from '../shared/infrastructure/dynamodb/dynamo.client.js';
import type { Persistence } from './container.types.js';

export async function persistenceFor(config: AppConfig): Promise<Persistence> {
  if (config.adapters === 'aws') {
    const aws = {
      client: createDocumentClient({ region: config.aws.region, endpoint: config.aws.dynamoDbEndpoint }),
      tableName: config.aws.tableName,
    };
    return {
      catalog: buildCatalogUseCases(createDynamoCatalogAdapters(aws)),
      checkoutAdapters: createDynamoCheckoutAdapters(aws),
      unitOfWork: new DynamoUnitOfWork(aws.client, aws.tableName),
    };
  }

  const catalog = buildCatalogUseCases(createInMemoryCatalogAdapters());
  await catalog.seedCatalog.execute();
  return {
    catalog,
    checkoutAdapters: createInMemoryCheckoutAdapters(),
    unitOfWork: new InMemoryUnitOfWork(),
  };
}
