import { buildContainer, type Container } from '../../composition/container.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';

/** Lo que manda el Provider de recursos personalizados de CDK; él responde a CloudFormation. */
export interface SeedEvent {
  readonly RequestType: 'Create' | 'Update' | 'Delete';
}

export interface SeedResult {
  readonly PhysicalResourceId: string;
  readonly Data: { readonly created: number };
}

export type SeedHandler = (event: SeedEvent) => Promise<SeedResult>;

export interface SeedHandlerOptions {
  readonly container?: () => Promise<Container>;
}

// El mismo id en cada respuesta: CloudFormation nunca reemplaza el recurso.
export const SEED_RESOURCE_ID = 'ladera-store-catalog-seed';

/** Siembra el catálogo al crear o actualizar la pila, sin tocar lo que ya existe; al borrarla no hace nada. */
export function createSeedHandler(options: SeedHandlerOptions = {}): SeedHandler {
  const container = options.container ?? (() => buildContainer(loadAppConfig(process.env)));
  let booting: Promise<Container> | undefined;

  return async (event) => {
    if (event.RequestType === 'Delete') return { PhysicalResourceId: SEED_RESOURCE_ID, Data: { created: 0 } };
    booting ??= container().catch((error: unknown) => {
      booting = undefined;
      throw error;
    });
    const seeded = await (await booting).catalog.seedCatalog.execute();
    return { PhysicalResourceId: SEED_RESOURCE_ID, Data: { created: seeded.ok ? seeded.value.created : 0 } };
  };
}

export const handler: SeedHandler = createSeedHandler();
