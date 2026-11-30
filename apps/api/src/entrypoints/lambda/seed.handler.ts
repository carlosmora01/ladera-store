import { buildContainer } from '../../composition/container.js';
import type { Container } from '../../composition/container.types.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';
import { SEED_RESOURCE_ID } from './seed-handler.constants.js';
import type { SeedHandler, SeedHandlerOptions } from './seed-handler.types.js';

/** Siembra el catálogo al crear o actualizar la pila, sin tocar lo que ya existe; al borrarla no hace nada. */
export function createSeedHandler(options: SeedHandlerOptions = {}): SeedHandler {
  const container = options.container ?? (() => buildContainer(loadAppConfig(process.env)));
  let booting: Promise<Container> | undefined;

  return async (event) => {
    const PhysicalResourceId = event.RequestType === 'Create' ? SEED_RESOURCE_ID : event.PhysicalResourceId;
    if (event.RequestType === 'Delete') return { PhysicalResourceId, Data: { created: 0 } };
    booting ??= container().catch((error: unknown) => {
      booting = undefined;
      throw error;
    });
    const seeded = await (await booting).catalog.seedCatalog.execute();
    return { PhysicalResourceId, Data: { created: seeded.ok ? seeded.value.created : 0 } };
  };
}

export const handler: SeedHandler = createSeedHandler();
