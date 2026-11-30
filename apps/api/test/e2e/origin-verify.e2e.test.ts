import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { anOrderBody, startApi, type Api } from './e2e.harness.js';

const SECRET = 'origin-secret-for-tests';
const ROUTES = [
  { method: 'GET', url: '/api/v1/health' },
  { method: 'GET', url: '/api/v1/products' },
  { method: 'GET', url: '/api/v1/products/geisha-narino' },
  { method: 'POST', url: '/api/v1/checkout/quotes' },
  { method: 'GET', url: '/api/v1/checkout/terms' },
  { method: 'POST', url: '/api/v1/transactions' },
  { method: 'POST', url: '/api/v1/transactions/lookup' },
] as const;

describe('with an origin secret configured', () => {
  let api: Api;

  beforeAll(async () => {
    api = await startApi({ originVerifySecret: SECRET });
  });

  afterAll(async () => {
    await api.app.close();
  });

  it.each(ROUTES)('requests without x-origin-verify answer 403 on $method $url', async ({ method, url }) => {
    const response = await api.app.inject({
      method,
      url,
      payload: method === 'POST' ? anOrderBody() : undefined,
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: 'FORBIDDEN', requestId: expect.any(String) } });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('a wrong secret answers 403 and the right one goes through, health included', async () => {
    const wrong = await api.app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-origin-verify': 'nope' },
    });
    const right = await api.app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-origin-verify': SECRET },
    });

    expect(wrong.statusCode).toBe(403);
    expect(wrong.body).not.toContain(SECRET);
    expect(right.statusCode).toBe(200);
    expect(right.json()).toEqual({ status: 'ok' });
  });

  it('an unknown route is still a plain 404', async () => {
    const response = await api.app.inject({ method: 'GET', url: '/api/v1/nowhere' });

    expect(response.statusCode).toBe(404);
  });
});

describe('without an origin secret', () => {
  it('does not ask for the header', async () => {
    const api = await startApi();

    const response = await api.app.inject({ method: 'GET', url: '/api/v1/health' });

    expect(response.statusCode).toBe(200);
    await api.app.close();
  });
});
