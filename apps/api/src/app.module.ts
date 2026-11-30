import { Module, type DynamicModule } from '@nestjs/common';

import { CompositionModule } from './composition/composition.module.js';
import type { Container } from './composition/container.types.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CheckoutModule } from './modules/checkout/checkout.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { HealthController } from './shared/adapters/in/http/health.controller.js';

@Module({ controllers: [HealthController] })
export class AppModule {
  /** La app completa sobre un contenedor ya armado. */
  static register(container: Container): DynamicModule {
    return {
      module: AppModule,
      imports: [CompositionModule.register(container), CatalogModule, CheckoutModule, PaymentsModule],
    };
  }
}
