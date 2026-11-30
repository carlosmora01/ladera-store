import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { AppModule } from '../../../../../../src/app.module.js';
import { buildContainer } from '../../../../../../src/composition/container.js';
import { productViewSchema } from '../../../../../../src/modules/catalog/adapters/in/http/product.dto.js';
import { loadAppConfig } from '../../../../../../src/shared/infrastructure/config/load-app-config.js';
import { createNestApp } from '../../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { MemoryLogger } from '../../../../../support/memory.logger.js';

describe('products over HTTP (in-memory adapters)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const container = await buildContainer(loadAppConfig({}), { logger: new MemoryLogger() });
    app = await createNestApp({
      modules: [AppModule.register(container)],
      swagger: false,
      logger: container.logger,
    });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/products answers the six products with price in cents', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/products' });

    expect(response.statusCode).toBe(200);
    const products = productViewSchema.array().parse(response.json());
    expect(products.map(({ id, stock, price }) => ({ id, stock, price }))).toEqual([
      { id: 'castillo-honey-tolima', stock: 41, price: { amountInCents: 5_200_000, currency: 'COP' } },
      { id: 'caturra-natural-cauca', stock: 0, price: { amountInCents: 6_100_000, currency: 'COP' } },
      { id: 'geisha-narino', stock: 3, price: { amountInCents: 9_600_000, currency: 'COP' } },
      { id: 'pink-bourbon-huila', stock: 24, price: { amountInCents: 6_800_000, currency: 'COP' } },
      { id: 'sidra-antioquia', stock: 12, price: { amountInCents: 8_400_000, currency: 'COP' } },
      { id: 'tipica-sierra-nevada', stock: 57, price: { amountInCents: 4_800_000, currency: 'COP' } },
    ]);
    for (const { id, image } of products) expect(image).toBe(`/products/${id}.webp`);
  });

  it('GET /api/v1/products/geisha-narino answers it', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/products/geisha-narino' });

    expect(response.statusCode).toBe(200);
    expect(productViewSchema.parse(response.json())).toMatchObject({
      id: 'geisha-narino',
      name: 'Geisha',
      region: 'Nariño',
      process: 'Lavado',
      altitudeMeters: 2_100,
      presentationGrams: 340,
      lot: '02',
      lotSize: 30,
      stock: 3,
      price: { amountInCents: 9_600_000, currency: 'COP' },
      image: '/products/geisha-narino.webp',
      isNewLot: false,
    });
  });

  it('an unknown product answers 404 PRODUCT_NOT_FOUND', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/products/no-such-coffee' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: 'PRODUCT_NOT_FOUND',
        message: 'The coffee does not exist.',
        details: { productId: 'no-such-coffee' },
        requestId: expect.any(String),
      },
    });
  });

  it('a malformed product id answers 400 VALIDATION_FAILED', async () => {
    const response = await app.inject({ method: 'GET', url: `/api/v1/products/${'x'.repeat(65)}` });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });
});
