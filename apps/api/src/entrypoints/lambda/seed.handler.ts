import { buildContainer, type Container } from '../../composition/container.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';

/** Lo que manda el Provider de recursos personalizados de CDK; él responde a CloudFormation. */
export type SeedEvent =
  | { readonly RequestType: 'Create' }
  | { readonly RequestType: 'Update' | 'Delete'; readonly PhysicalResourceId: string };

export interface SeedResult {
  readonly PhysicalResourceId: string;
  readonly Data: { readonly created: number };
}

export type SeedHandler = (event: SeedEvent) => Promise<SeedResult>;

export interface SeedHandlerOptions {
  readonly container?: () => Promise<Container>;
}

// El id al crear; en Update y Delete se responde el que ya tiene la pila, o CloudFormation lo toma como reemplazo.
export const SEED_RESOURCE_ID = 'ladera-store-catalog-seed';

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
