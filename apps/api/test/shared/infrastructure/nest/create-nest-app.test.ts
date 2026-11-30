import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { AppModule } from '../../../../src/app.module.js';
import { createNestApp } from '../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { MemoryLogger } from '../../../support/memory.logger.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Controller('echo')
class EchoController {
  @Post()
  echo(@Body() body: unknown): unknown {
    return body;
  }

  @Get(':id')
  one(@Param('id') id: string): unknown {
    return { id };
  }
}

/** `onResponse` corre cuando la respuesta ya salió: se deja pasar un turno del bucle de eventos. */
const untilHooksRan = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

@Module({ controllers: [EchoController] })
class EchoModule {}

@Module({
  providers: [
    {
      provide: 'BROKEN',
      useFactory: () => {
        throw new Error('provider failed');
      },
    },
  ],
})
class BrokenModule {}

describe('createNestApp', () => {
  let app: NestFastifyApplication | undefined;
  let logger: MemoryLogger;

  beforeEach(() => {
    logger = new MemoryLogger();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function startApp(modules: unknown[]): Promise<NestFastifyApplication> {
    app = await createNestApp({ modules, swagger: false, logger });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return app;
  }

  it('creates a UUID request id when the client sends none', async () => {
    const started = await startApp([AppModule]);

    const response = await started.inject({ method: 'GET', url: '/api/v1/health' });

    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it.each([
    ['spaces', 'has spaces'],
    ['a semicolon', 'semi;colon'],
    ['more than 128 characters', 'x'.repeat(129)],
  ])('replaces an x-request-id with %s by a UUID', async (_label, unsafeId) => {
    const started = await startApp([AppModule]);

    const response = await started.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': unsafeId },
    });

    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('answers 413 to a body over 16 KiB and accepts one under it', async () => {
    const started = await startApp([EchoModule]);
    const headers = { 'content-type': 'application/json' };

    const small = await started.inject({
      method: 'POST',
      url: '/api/v1/echo',
      headers,
      payload: JSON.stringify({ text: 'x'.repeat(1_000) }),
    });
    const large = await started.inject({
      method: 'POST',
      url: '/api/v1/echo',
      headers,
      payload: JSON.stringify({ text: 'x'.repeat(17_000) }),
    });

    expect(small.statusCode).toBe(201);
    expect(large.statusCode).toBe(413);
  });

  it('accepts a dynamic module', async () => {
    const started = await startApp([{ module: EchoModule }]);

    const response = await started.inject({
      method: 'POST',
      url: '/api/v1/echo',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ ok: true }),
    });

    expect(response.json()).toEqual({ ok: true });
  });

  it.each([
    ['a string', 'not a module'],
    ['null', null],
    ['a number', 42],
  ])('rejects %s as a module', async (_label, notAModule) => {
    await expect(createNestApp({ modules: [notAModule], swagger: false, logger })).rejects.toThrow(TypeError);
  });

  it('logs one line per request with requestId, method, route, statusCode and durationMs, and never the body or headers', async () => {
    const started = await startApp([EchoModule]);

    await started.inject({
      method: 'POST',
      url: '/api/v1/echo?phone=3001234567',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer token-for-tests',
        cookie: 'session=for-tests',
        'x-request-id': 'req-log-1',
      },
      payload: JSON.stringify({ email: 'ana@example.test' }),
    });
    await untilHooksRan();

    expect(logger.entries).toEqual([
      {
        level: 'info',
        message: 'request completed',
        context: {
          requestId: 'req-log-1',
          method: 'POST',
          route: '/api/v1/echo',
          statusCode: 201,
          durationMs: expect.any(Number),
        },
      },
    ]);
    const logged = JSON.stringify(logger.entries);
    for (const leak of ['ana@example.test', 'token-for-tests', 'for-tests', '3001234567', '127.0.0.1']) {
      expect(logged).not.toContain(leak);
    }
  });

  it('logs the route pattern, not the path with its parameters', async () => {
    const started = await startApp([EchoModule]);

    await started.inject({ method: 'GET', url: '/api/v1/echo/secret-id-123' });
    await untilHooksRan();

    expect(logger.entries[0]?.context).toMatchObject({ route: '/api/v1/echo/:id', statusCode: 200 });
    expect(JSON.stringify(logger.entries)).not.toContain('secret-id-123');
  });

  it('logs a request that matches no route as unmatched, without its path', async () => {
    const started = await startApp([EchoModule]);

    await started.inject({ method: 'GET', url: '/api/v1/other/secret-id-456' });
    await untilHooksRan();

    expect(logger.entries[0]?.context).toMatchObject({ route: 'unmatched', statusCode: 404 });
    expect(JSON.stringify(logger.entries)).not.toContain('secret-id-456');
  });

  it('serves the OpenAPI document and Swagger UI when swagger is on', async () => {
    app = await createNestApp({ modules: [AppModule], swagger: true, logger });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    const document = await app.inject({ method: 'GET', url: '/api/docs-json' });
    const ui = await app.inject({ method: 'GET', url: '/api/docs/' });

    expect(document.statusCode).toBe(200);
    expect(Object.keys(document.json<{ paths: object }>().paths)).toContain('/api/v1/health');
    expect(ui.statusCode).toBe(200);
    expect(ui.headers['content-type']).toContain('text/html');
  });

  it('serves no documentation when swagger is off', async () => {
    const started = await startApp([AppModule]);

    const response = await started.inject({ method: 'GET', url: '/api/docs-json' });

    expect(response.statusCode).toBe(404);
  });

  it('rejects with the error of a provider that fails to build instead of exiting the process', async () => {
    await expect(createNestApp({ modules: [BrokenModule], swagger: false, logger })).rejects.toThrow(
      'provider failed',
    );
  });
});
