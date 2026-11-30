import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Body, Controller, Module, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { z } from 'zod';

import { DomainErrorException } from '../../../../../src/shared/adapters/in/http/domain-error.exception.js';
import { ZodValidationPipe } from '../../../../../src/shared/adapters/in/http/zod-validation.pipe.js';
import { createNestApp } from '../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

const orderSchema = z.object({
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number().int().min(1) })).min(1),
  note: z.string().default('none'),
});

@Controller('orders')
class OrdersController {
  @Post()
  place(@Body(new ZodValidationPipe(orderSchema)) order: z.output<typeof orderSchema>): unknown {
    return order;
  }
}

@Module({ controllers: [OrdersController] })
class OrdersModule {}

function thrownBy(action: () => unknown): DomainErrorException {
  try {
    action();
  } catch (error) {
    if (error instanceof DomainErrorException) return error;
    throw error;
  }
  throw new Error('expected the pipe to throw');
}

describe('ZodValidationPipe', () => {
  describe('in a route', () => {
    let app: NestFastifyApplication;

    beforeEach(async () => {
      app = await createNestApp({ modules: [OrdersModule], swagger: false, logger: new MemoryLogger() });
      await app.init();
      await app.getHttpAdapter().getInstance().ready();
    });

    afterEach(async () => {
      await app.close();
    });

    const place = (payload: unknown) =>
      app.inject({ method: 'POST', url: '/api/v1/orders', payload: payload as object });

    it('answers 400 VALIDATION_FAILED with the path and message of each issue', async () => {
      const response = await place({ items: [{ productId: 'geisha', quantity: 0 }] });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: {
          code: 'VALIDATION_FAILED',
          message: 'The request is not valid.',
          details: { issues: [{ path: 'items.0.quantity', message: expect.any(String) }] },
          requestId: response.headers['x-request-id'],
        },
      });
    });

    it('reports every issue of the body', async () => {
      const response = await place({ items: [{ productId: '', quantity: 'many' }] });

      const { issues } = response.json<{ error: { details: { issues: { path: string }[] } } }>().error
        .details;
      expect(issues.map((issue) => issue.path)).toEqual(['items.0.productId', 'items.0.quantity']);
    });

    it('never echoes the rejected values', async () => {
      const response = await place({ items: [{ productId: 'geisha', quantity: 'secret-looking-text' }] });

      expect(response.body).not.toContain('secret-looking-text');
    });

    it('answers 400 for a body that is not an object', async () => {
      const response = await place([1, 2]);

      expect(response.statusCode).toBe(400);
      expect(response.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_FAILED');
    });

    it('passes the parsed value, with its defaults, to the handler', async () => {
      const response = await place({ items: [{ productId: 'geisha', quantity: 2 }], ignored: true });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ items: [{ productId: 'geisha', quantity: 2 }], note: 'none' });
    });
  });

  describe('transform', () => {
    it('returns the parsed value', () => {
      const pipe = new ZodValidationPipe(z.object({ id: z.string().trim() }));

      expect(pipe.transform({ id: '  abc  ' })).toEqual({ id: 'abc' });
    });

    it('throws a validation domain error with an empty path for a root-level issue', () => {
      const pipe = new ZodValidationPipe(z.string());

      expect(thrownBy(() => pipe.transform(42)).error).toMatchObject({
        code: 'VALIDATION_FAILED',
        kind: 'validation',
        details: { issues: [{ path: '' }] },
      });
    });

    it('reports at most 20 issues', () => {
      const pipe = new ZodValidationPipe(z.array(z.string()));

      const { details } = thrownBy(() => pipe.transform(Array.from({ length: 50 }, () => 1))).error;

      expect((details as { issues: unknown[] }).issues).toHaveLength(20);
    });
  });
});
