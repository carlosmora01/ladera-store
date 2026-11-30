import {
  buildCatalogUseCases,
  createDynamoCatalogAdapters,
  createInMemoryCatalogAdapters,
  type CatalogUseCases,
} from '../modules/catalog/catalog.wiring.js';
import { JsonLogger } from '../shared/adapters/out/json.logger.js';
import type { Logger } from '../shared/application/ports/logger.port.js';
import type { AppConfig } from '../shared/infrastructure/config/app-config.schema.js';
import { createDocumentClient } from '../shared/infrastructure/dynamodb/dynamo.client.js';

/** Los adaptadores que comparten los módulos; las pruebas pueden reemplazarlos. */
export interface SharedAdapters {
  readonly logger: Logger;
}

export interface Container {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly catalog: CatalogUseCases;
}

/** Arma el núcleo según `config.adapters`: en memoria (con el catálogo sembrado) o sobre DynamoDB. */
export async function buildContainer(
  config: AppConfig,
  overrides: Partial<SharedAdapters> = {},
): Promise<Container> {
  const logger = overrides.logger ?? new JsonLogger();

  if (config.adapters === 'aws') {
    const client = createDocumentClient({ region: config.aws.region, endpoint: config.aws.dynamoDbEndpoint });
    const adapters = createDynamoCatalogAdapters({ client, tableName: config.aws.tableName });
    return { config, logger, catalog: buildCatalogUseCases(adapters) };
  }

  const catalog = buildCatalogUseCases(createInMemoryCatalogAdapters());
  await catalog.seedCatalog.execute();
  return { config, logger, catalog };
}
