import type { SchemaObject } from '@nestjs/swagger';
import { z, type ZodType } from 'zod';

/**
 * El JSON Schema nativo de Zod 4 en forma de OpenAPI 3.0, para `@ApiBody` y `@ApiResponse`.
 * Por omisión describe lo que llega por el cable (`input`); `'output'` describe lo que el esquema entrega.
 * Lo que JSON Schema no puede expresar (una transformación) se deja como lo que traiga el cable, sin fallar.
 */
export function openApiSchema(schema: ZodType, io: 'input' | 'output' = 'input'): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io, unrepresentable: 'any' }) as SchemaObject;
}
