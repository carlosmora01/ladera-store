import type { ModuleMetadata } from '@nestjs/common';

import type { Logger } from '../../application/ports/logger.port.js';

export type ModuleImport = NonNullable<ModuleMetadata['imports']>[number];

export interface CreateNestAppOptions {
  modules: unknown[];
  // Publica el documento OpenAPI y Swagger UI en `/api/docs`.
  swagger: boolean;
  // Lo usan el filtro global de errores y el registro de cada petición.
  logger: Logger;
  // Con secreto, toda ruta exige `x-origin-verify` con ese valor.
  originVerifySecret?: string;
}
