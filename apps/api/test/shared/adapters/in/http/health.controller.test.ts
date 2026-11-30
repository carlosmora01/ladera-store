import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { AppModule } from '../../../../../src/app.module.js';
import { createNestApp } from '../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

describe('GET /api/v1/health', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createNestApp({ modules: [AppModule], swagger: false, logger: new MemoryLogger() });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health answers 200 with status ok', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('echoes x-request-id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': 'req-from-the-client-123' },
    });

    expect(response.headers['x-request-id']).toBe('req-from-the-client-123');
  });
});
