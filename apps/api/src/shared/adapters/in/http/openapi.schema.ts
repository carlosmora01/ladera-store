import type { SchemaObject } from '@nestjs/swagger';
import { z, type ZodType } from 'zod';

/** El JSON Schema de Zod 4 en forma de OpenAPI 3.0; `'output'` describe lo que el esquema entrega. */
export function openApiSchema(schema: ZodType, io: 'input' | 'output' = 'input'): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io, unrepresentable: 'any' }) as SchemaObject;
}
