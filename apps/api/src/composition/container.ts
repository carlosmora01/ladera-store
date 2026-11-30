import {
  buildCatalogUseCases,
  createDynamoCatalogAdapters,
  createInMemoryCatalogAdapters,
  type CatalogUseCases,
} from '../modules/catalog/catalog.wiring.js';
import type { PaymentGateway } from '../modules/checkout/application/ports/payment-gateway.port.js';
import {
  buildCheckoutUseCases,
  createDynamoCheckoutAdapters,
  createInMemoryCheckoutAdapters,
  type CheckoutAdapters,
  type CheckoutUseCases,
} from '../modules/checkout/checkout.wiring.js';
import { DynamoUnitOfWork } from '../shared/adapters/out/dynamo.unit-of-work.js';
import { InMemoryUnitOfWork } from '../shared/adapters/out/in-memory.unit-of-work.js';
import { JsonLogger } from '../shared/adapters/out/json.logger.js';
import { NodeHasher } from '../shared/adapters/out/node.hasher.js';
import { SystemClock } from '../shared/adapters/out/system.clock.js';
import { UuidV7Generator } from '../shared/adapters/out/uuid-v7.generator.js';
import type { Clock } from '../shared/application/ports/clock.port.js';
import type { Hasher } from '../shared/application/ports/hasher.port.js';
import type { IdGenerator } from '../shared/application/ports/id-generator.port.js';
import type { Logger } from '../shared/application/ports/logger.port.js';
import type { UnitOfWork } from '../shared/application/ports/unit-of-work.port.js';
import type { AppConfig } from '../shared/infrastructure/config/app-config.schema.js';
import { createDocumentClient } from '../shared/infrastructure/dynamodb/dynamo.client.js';
import { productCatalogOver, stockReservationsOver } from './checkout-catalog.bridge.js';

/** Los adaptadores que comparten los módulos; las pruebas pueden reemplazarlos. */
export interface SharedAdapters {
  readonly logger: Logger;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly hasher: Hasher;
  readonly paymentGateway: PaymentGateway;
}

export interface Container {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly catalog: CatalogUseCases;
  readonly checkout: CheckoutUseCases;
}

// Sin pasarela conectada, ningún cobro obtiene respuesta: las transacciones quedan pendientes.
const OFFLINE_GATEWAY: PaymentGateway = {
  charge: () => Promise.resolve({ kind: 'unknown' }),
  fetch: () => Promise.resolve({ kind: 'unknown' }),
  findByReference: () => Promise.resolve({ kind: 'unknown' }),
};

/** Arma el núcleo según `config.adapters`: en memoria (con el catálogo sembrado) o sobre DynamoDB. */
export async function buildContainer(
  config: AppConfig,
  overrides: Partial<SharedAdapters> = {},
): Promise<Container> {
  const logger = overrides.logger ?? new JsonLogger();
  const shared = {
    logger,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new UuidV7Generator(),
    hasher: overrides.hasher ?? new NodeHasher(),
    paymentGateway: overrides.paymentGateway ?? OFFLINE_GATEWAY,
  };

  if (config.adapters === 'aws') {
    const aws = {
      client: createDocumentClient({ region: config.aws.region, endpoint: config.aws.dynamoDbEndpoint }),
      tableName: config.aws.tableName,
    };
    const catalog = buildCatalogUseCases(createDynamoCatalogAdapters(aws));
    const unitOfWork = new DynamoUnitOfWork(aws.client, aws.tableName);
    return {
      config,
      logger,
      catalog,
      checkout: buildCheckout(catalog, createDynamoCheckoutAdapters(aws), unitOfWork, shared),
    };
  }

  const catalog = buildCatalogUseCases(createInMemoryCatalogAdapters());
  await catalog.seedCatalog.execute();
  const checkout = buildCheckout(catalog, createInMemoryCheckoutAdapters(), new InMemoryUnitOfWork(), shared);
  return { config, logger, catalog, checkout };
}

function buildCheckout(
  catalog: CatalogUseCases,
  adapters: CheckoutAdapters,
  unitOfWork: UnitOfWork,
  shared: SharedAdapters,
): CheckoutUseCases {
  return buildCheckoutUseCases({
    ...adapters,
    productCatalog: productCatalogOver(catalog),
    stockReservations: stockReservationsOver(catalog),
    unitOfWork,
    ...shared,
  });
}
