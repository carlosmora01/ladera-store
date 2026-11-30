import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';

import { errorEnvelopeSchema } from './api-errors.schemas.js';
import type { DocumentedError } from './api-errors.types.js';
import { openApiSchema } from './openapi.schema.js';

/** Declara las respuestas de error de una ruta con el sobre de errores. */
export function ApiErrors(...errors: readonly DocumentedError[]): MethodDecorator {
  return applyDecorators(
    ...errors.map(({ status, description }) =>
      ApiResponse({ status, description, schema: openApiSchema(errorEnvelopeSchema, 'output') }),
    ),
  );
}
