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
} from '../modules/checkout/checkout.wiring.js';
import type { CheckoutAdapters, CheckoutUseCases } from '../modules/checkout/checkout.wiring.types.js';
import {
  buildPaymentsUseCases,
  createPaymentsAdapters,
  type PaymentsUseCases,
} from '../modules/payments/payments.wiring.js';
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
import { paymentGatewayOver, paymentResultsOver } from './checkout-payments.bridge.js';

/** Los adaptadores que comparten los módulos; las pruebas pueden reemplazarlos. */
export interface SharedAdapters {
  readonly logger: Logger;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly hasher: Hasher;
  /** Por omisión, la pasarela de payments (la falsa o la real, según la configuración). */
  readonly paymentGateway: PaymentGateway;
}

export interface Container {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly catalog: CatalogUseCases;
  readonly checkout: CheckoutUseCases;
  readonly payments: PaymentsUseCases;
}

interface Persistence {
  readonly catalog: CatalogUseCases;
  readonly checkoutAdapters: CheckoutAdapters;
  readonly unitOfWork: UnitOfWork;
}

/** Arma el núcleo según `config.adapters`: en memoria (con el catálogo sembrado) o sobre DynamoDB. */
export async function buildContainer(
  config: AppConfig,
  overrides: Partial<SharedAdapters> = {},
): Promise<Container> {
  const logger = overrides.logger ?? new JsonLogger();
  const clock = overrides.clock ?? new SystemClock();
  const hasher = overrides.hasher ?? new NodeHasher();
  const { catalog, checkoutAdapters, unitOfWork } = await persistenceFor(config);

  // payments resuelve los avisos con el checkout que se arma justo después.
  const payments = buildPaymentsUseCases({
    ...createPaymentsAdapters(config.gateway, { clock, region: config.aws.region }),
    hasher,
    logger,
    environment: config.gateway.eventsEnvironment,
    results: paymentResultsOver(() => checkout.settleTransaction),
  });
  const checkout = buildCheckoutUseCases({
    ...checkoutAdapters,
    productCatalog: productCatalogOver(catalog),
    stockReservations: stockReservationsOver(catalog),
    paymentGateway: overrides.paymentGateway ?? paymentGatewayOver(payments),
    unitOfWork,
    clock,
    ids: overrides.ids ?? new UuidV7Generator(),
    hasher,
    logger,
  });

  return { config, logger, catalog, checkout, payments };
}

async function persistenceFor(config: AppConfig): Promise<Persistence> {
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
