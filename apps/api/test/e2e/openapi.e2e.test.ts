import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { OpenAPIObject, OperationObject } from '@nestjs/swagger';

import { buildOpenApiDocument } from '../../src/shared/infrastructure/nest/openapi.document.js';
import { startApi, type Api } from './e2e.harness.js';

const committed = (): unknown =>
  JSON.parse(readFileSync(new URL('../../openapi.json', import.meta.url), 'utf8'));

describe('the OpenAPI document', () => {
  let api: Api;
  let document: OpenAPIObject;

  beforeAll(async () => {
    api = await startApi();
    document = buildOpenApiDocument(api.app);
  });

  afterAll(async () => {
    await api.app.close();
  });

  const operations = (): { path: string; method: string; operation: OperationObject }[] =>
    Object.entries(document.paths).flatMap(([path, item]) =>
      (['get', 'post'] as const).flatMap((method) => {
        const operation = item[method];
        return operation === undefined ? [] : [{ path, method, operation }];
      }),
    );

  it('openapi.json matches the generated document', () => {
    expect(committed()).toEqual(JSON.parse(JSON.stringify(document)));
  });

  it('declares a relative server, so it works on the site and on the api domain', () => {
    expect(document.servers).toEqual([{ url: '/' }]);
  });

  it('has every endpoint of the API', () => {
    expect(
      operations()
        .map(({ method, path }) => `${method.toUpperCase()} ${path}`)
        .sort(),
    ).toEqual(
      [
        'GET /api/v1/checkout/terms',
        'GET /api/v1/health',
        'GET /api/v1/products',
        'GET /api/v1/products/{productId}',
        'GET /api/v1/transactions/{transactionId}',
        'POST /api/v1/checkout/quotes',
        'POST /api/v1/transactions',
        'POST /api/v1/transactions/lookup',
        'POST /api/v1/webhooks/payment-gateway',
      ].sort(),
    );
  });

  it('describes every error response with the error envelope', () => {
    const errors = operations().flatMap(({ operation, path, method }) =>
      Object.entries(operation.responses)
        .filter(([status]) => Number(status) >= 400)
        .map(([status, response]) => ({
          where: `${method} ${path} ${status}`,
          response,
        })),
    );

    expect(errors.length).toBeGreaterThan(10);
    for (const { where, response } of errors) {
      const content = (response as { content?: Record<string, { schema?: { properties?: object } }> })
        .content;
      const properties = content?.['application/json']?.schema?.properties as
        Record<string, unknown> | undefined;
      expect({ where, envelope: properties?.error !== undefined }).toEqual({ where, envelope: true });
    }
  });

  it('GET /products/{productId} declares the 400 and the envelope for the 404', () => {
    const operation = document.paths['/api/v1/products/{productId}']?.get;

    expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '404']));
  });

  it('the webhook declares 200, 400 and 401', () => {
    const operation = document.paths['/api/v1/webhooks/payment-gateway']?.post;

    expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(['200', '400', '401']));
  });

  it('POST /transactions requires the Idempotency-Key header and answers 201, 200, 409 and 422', () => {
    const operation = document.paths['/api/v1/transactions']?.post;

    expect(operation?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true }),
      ]),
    );
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '201', '400', '404', '409', '422']),
    );
  });
});
