import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { z } from 'zod';

import { openApiSchema } from './openapi.schema.js';

/** La forma de todo error del API, para el documento OpenAPI. */
export const errorEnvelopeSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
    requestId: z.string(),
  }),
});

export interface DocumentedError {
  readonly status: number;
  /** Los códigos que puede traer, para quien lee el documento. */
  readonly description: string;
}

/** Declara las respuestas de error de una ruta con el sobre de errores. */
export function ApiErrors(...errors: readonly DocumentedError[]): MethodDecorator {
  return applyDecorators(
    ...errors.map(({ status, description }) =>
      ApiResponse({ status, description, schema: openApiSchema(errorEnvelopeSchema, 'output') }),
    ),
  );
}
