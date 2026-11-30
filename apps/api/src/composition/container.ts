import { buildCheckoutUseCases } from '../modules/checkout/checkout.wiring.js';
import { buildPaymentsUseCases, createPaymentsAdapters } from '../modules/payments/payments.wiring.js';
import { JsonLogger } from '../shared/adapters/out/json.logger.js';
import { NodeHasher } from '../shared/adapters/out/node.hasher.js';
import { SystemClock } from '../shared/adapters/out/system.clock.js';
import { UuidV7Generator } from '../shared/adapters/out/uuid-v7.generator.js';
import type { AppConfig } from '../shared/infrastructure/config/app-config.types.js';
import { productCatalogOver, stockReservationsOver } from './checkout-catalog.bridge.js';
import { paymentGatewayOver, paymentResultsOver } from './checkout-payments.bridge.js';
import type { Container, SharedAdapters } from './container.types.js';
import { persistenceFor } from './persistence.factory.js';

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
