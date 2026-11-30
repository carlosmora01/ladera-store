import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { openApiSchema } from '../../../../../src/shared/adapters/in/http/openapi.schema.js';

describe('openApiSchema', () => {
  const schema = z.object({
    items: z.array(z.object({ productId: z.string(), quantity: z.number().int().min(1) })),
    note: z.string().nullable().optional(),
  });

  it('turns a Zod schema into an OpenAPI 3.0 schema object', () => {
    expect(openApiSchema(schema)).toEqual({
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              productId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
            },
            required: ['productId', 'quantity'],
          },
        },
        note: { type: 'string', nullable: true },
      },
      required: ['items'],
    });
  });

  it('carries no $schema keyword, which is not valid inside an OpenAPI document', () => {
    expect(openApiSchema(schema)).not.toHaveProperty('$schema');
  });

  it('describes the input of the schema: a field with a default is optional', () => {
    expect(openApiSchema(z.object({ currency: z.string().default('COP') }))).toEqual({
      type: 'object',
      properties: { currency: { type: 'string', default: 'COP' } },
    });
  });

  it('describes the output of the schema when asked', () => {
    expect(openApiSchema(z.object({ currency: z.string().default('COP') }), 'output')).toMatchObject({
      required: ['currency'],
    });
  });

  it('describes the wire shape of a schema with a transform instead of throwing', () => {
    expect(openApiSchema(z.string().transform(Number))).toEqual({ type: 'string' });
  });
});
