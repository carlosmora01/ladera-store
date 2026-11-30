import type { CatalogUseCases } from '../modules/catalog/catalog.wiring.types.js';
import type { PaymentGateway } from '../modules/checkout/application/ports/payment-gateway.port.js';
import type { CheckoutAdapters, CheckoutUseCases } from '../modules/checkout/checkout.wiring.types.js';
import type { PaymentsUseCases } from '../modules/payments/payments.wiring.types.js';
import type { Clock } from '../shared/application/ports/clock.port.js';
import type { Hasher } from '../shared/application/ports/hasher.port.js';
import type { IdGenerator } from '../shared/application/ports/id-generator.port.js';
import type { Logger } from '../shared/application/ports/logger.port.js';
import type { UnitOfWork } from '../shared/application/ports/unit-of-work.port.js';
import type { AppConfig } from '../shared/infrastructure/config/app-config.types.js';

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

export interface Persistence {
  readonly catalog: CatalogUseCases;
  readonly checkoutAdapters: CheckoutAdapters;
  readonly unitOfWork: UnitOfWork;
}
