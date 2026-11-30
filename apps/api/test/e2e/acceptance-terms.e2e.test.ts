import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { acceptanceTermsSchema } from '../../src/modules/payments/adapters/in/http/acceptance-terms.schemas.js';
import { gatewayUnavailable } from '../../src/modules/payments/domain/payments.errors.js';
import { AsyncResult } from '../../src/shared/domain/result.js';
import { get, startApi, type Api } from './e2e.harness.js';

const TERMS_URL = '/api/v1/checkout/terms';

describe('GET /api/v1/checkout/terms', () => {
  let api: Api;

  beforeEach(async () => {
    api = await startApi();
  });

  afterEach(async () => {
    await api.app.close();
  });

  it('answers the two terms with https permalinks and no-store', async () => {
    const response = await get(api, TERMS_URL);

    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(acceptanceTermsSchema.parse(response.json())).toEqual({
      endUserPolicy: { token: 'fake-end-user-policy-1', permalink: expect.stringMatching(/^https:\/\//) },
      personalDataAuth: {
        token: 'fake-personal-data-auth-1',
        permalink: expect.stringMatching(/^https:\/\//),
      },
    });
  });

  it('gives fresh tokens on every call', async () => {
    const first = acceptanceTermsSchema.parse((await get(api, TERMS_URL)).json());
    const second = acceptanceTermsSchema.parse((await get(api, TERMS_URL)).json());

    expect(second.endUserPolicy.token).not.toBe(first.endUserPolicy.token);
    expect(second.personalDataAuth.token).not.toBe(first.personalDataAuth.token);
  });

  it('answers 503 PAYMENT_GATEWAY_UNAVAILABLE in the error envelope when the gateway is down', async () => {
    jest
      .spyOn(api.container.payments.getAcceptanceTerms, 'execute')
      .mockReturnValue(AsyncResult.err(gatewayUnavailable()));

    const response = await get(api, TERMS_URL);

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: {
        code: 'PAYMENT_GATEWAY_UNAVAILABLE',
        message: 'The payment gateway is unavailable. Try again later.',
        requestId: response.headers['x-request-id'],
      },
    });
  });
});

describe('GET /api/v1/checkout/terms with an origin secret configured', () => {
  let api: Api;

  beforeEach(async () => {
    api = await startApi({ originVerifySecret: 'origin-secret-for-tests' });
  });

  afterEach(async () => {
    await api.app.close();
  });

  it('refuses a request that skips the origin and serves the one that carries the secret', async () => {
    const refused = await get(api, TERMS_URL);
    const served = await api.app.inject({
      method: 'GET',
      url: TERMS_URL,
      headers: { 'x-origin-verify': 'origin-secret-for-tests' },
    });

    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
    expect(served.statusCode).toBe(200);
  });
});
