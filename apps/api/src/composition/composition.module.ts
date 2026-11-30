import { Module, type DynamicModule } from '@nestjs/common';

import type { Container } from './container.types.js';
import { TOKENS } from './tokens.js';

/** Módulo global: entrega a los controladores lo que armó la composición. */
@Module({})
export class CompositionModule {
  static register(container: Container): DynamicModule {
    const providers = [
      { provide: TOKENS.container, useValue: container },
      { provide: TOKENS.catalog, useValue: container.catalog },
      { provide: TOKENS.checkout, useValue: container.checkout },
      { provide: TOKENS.payments, useValue: container.payments },
    ];
    return {
      module: CompositionModule,
      global: true,
      providers,
      exports: providers.map((provider) => provider.provide),
    };
  }
}
