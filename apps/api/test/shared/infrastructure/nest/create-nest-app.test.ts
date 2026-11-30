import { afterEach, describe, expect, it } from '@jest/globals';
import { Body, Controller, Module, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { AppModule } from '../../../../src/app.module.js';
import { createNestApp } from '../../../../src/shared/infrastructure/nest/create-nest-app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Controller('echo')
class EchoController {
  @Post()
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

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

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function startApp(modules: unknown[]): Promise<NestFastifyApplication> {
    app = await createNestApp({ modules, swagger: false });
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
    await expect(createNestApp({ modules: [notAModule], swagger: false })).rejects.toThrow(TypeError);
  });

  it('rejects with the error of a provider that fails to build instead of exiting the process', async () => {
    await expect(createNestApp({ modules: [BrokenModule], swagger: false })).rejects.toThrow(
      'provider failed',
    );
  });
});
