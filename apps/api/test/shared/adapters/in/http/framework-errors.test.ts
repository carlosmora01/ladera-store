import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Controller, Get, Module, Param } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { frameworkErrors } from '../../../../../src/shared/adapters/in/http/framework-errors.js';
import { createNestApp } from '../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

@Controller('echo')
class EchoController {
  @Get(':id')
  one(@Param('id') id: string): unknown {
    return { id };
  }
}

@Module({ controllers: [EchoController] })
class EchoModule {}

/** `onResponse` corre cuando la respuesta ya salió: se deja pasar un turno del bucle de eventos. */
const untilHooksRan = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('framework errors raised before a route is chosen', () => {
  let app: NestFastifyApplication;
  let logger: MemoryLogger;

  beforeEach(async () => {
    logger = new MemoryLogger();
    app = await createNestApp({ modules: [EchoModule], swagger: false, logger });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it.each([
    ['an invalid percent escape in the path', '/api/v1/%', 400, 'BAD_URL', 'The request URL is not valid.'],
    [
      'an invalid percent escape in a path parameter',
      '/api/v1/echo/%zz',
      400,
      'BAD_URL',
      'The request URL is not valid.',
    ],
    [
      'a path parameter over 100 characters',
      `/api/v1/echo/${'a'.repeat(101)}`,
      414,
      'URI_TOO_LONG',
      'The request URL is too long.',
    ],
  ])('answers %s in the standard shape', async (_label, url, status, code, message) => {
    const response = await app.inject({ method: 'GET', url, headers: { 'x-request-id': 'req-framework-1' } });

    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['x-request-id']).toBe('req-framework-1');
    expect(response.json()).toEqual({ error: { code, message, requestId: 'req-framework-1' } });
  });

  it('creates a request id when the client sends none', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/%' });

    const requestId = response.headers['x-request-id'];
    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(response.json<{ error: { requestId: string } }>().error.requestId).toBe(requestId);
  });

  it.each([['/api/v1/%'], ['/api/v1/echo/%zz'], [`/api/v1/echo/${'a'.repeat(101)}`]])(
    'never echoes the path of %s',
    async (url) => {
      const response = await app.inject({ method: 'GET', url });

      expect(response.body).not.toContain('%');
      expect(response.body).not.toContain('zz');
      expect(response.body).not.toContain('aaaa');
      expect(response.body).not.toContain('/api/v1');
    },
  );

  it('logs one line for the request as unmatched, without its path', async () => {
    const url = `/api/v1/echo/${'secret'.repeat(20)}`;

    const response = await app.inject({ method: 'GET', url, headers: { 'x-request-id': 'req-framework-2' } });
    await untilHooksRan();

    expect(response.statusCode).toBe(414);
    expect(logger.entries).toEqual([
      {
        level: 'info',
        message: 'request completed',
        context: {
          requestId: 'req-framework-2',
          method: 'GET',
          route: 'unmatched',
          statusCode: 414,
          durationMs: expect.any(Number),
        },
      },
    ]);
    expect(JSON.stringify(logger.entries)).not.toContain('secret');
    const { durationMs } = logger.entries[0]?.context as { durationMs: number };
    expect(Number.isFinite(durationMs) && durationMs >= 0).toBe(true);
  });
});

describe('frameworkErrors', () => {
  it('answers an error it does not know as 500 INTERNAL_ERROR without its message, and logs it', () => {
    const logger = new MemoryLogger();
    const sent: { status?: number; headers: Record<string, string>; body?: unknown } = { headers: {} };
    const reply = {
      statusCode: 200,
      elapsedTime: 1.26,
      header(name: string, value: string) {
        sent.headers[name] = value;
        return reply;
      },
      status(code: number) {
        sent.status = code;
        reply.statusCode = code;
        return reply;
      },
      send(body: unknown) {
        sent.body = body;
        return reply;
      },
    };
    const error = Object.assign(new Error('unexpected: 10.0.0.7'), { code: 'FST_ERR_ASYNC_CONSTRAINT' });

    frameworkErrors(logger)(
      error,
      { id: 'req-9', method: 'GET' } as FastifyRequest,
      reply as unknown as FastifyReply,
    );

    expect(sent.status).toBe(500);
    expect(sent.headers).toEqual({ 'x-request-id': 'req-9' });
    expect(sent.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong. Try again later.',
        requestId: 'req-9',
      },
    });
    expect(logger.entries).toEqual([
      { level: 'error', message: 'unhandled error', context: { requestId: 'req-9', method: 'GET', error } },
      {
        level: 'info',
        message: 'request completed',
        context: { requestId: 'req-9', method: 'GET', route: 'unmatched', statusCode: 500, durationMs: 1.3 },
      },
    ]);
  });
});
