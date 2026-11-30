import { describe, expect, it } from '@jest/globals';

import { ConnectionError, StoreApiError } from '../../../src/ports/port.errors';
import { failureOf } from '../../support/failure-of';
import { errorBody, setup } from '../../support/store-api-views';

const terms = {
  endUserPolicy: { token: 'policy-token', permalink: 'https://example.com/legal/reglamento.pdf' },
  personalDataAuth: { token: 'data-token', permalink: 'https://example.com/legal/datos.pdf' },
};

describe('getLegalTerms', () => {
  it('asks GET /checkout/terms and gives both contracts as they come', async () => {
    const { api, fetchFn } = setup([{ json: terms }]);

    expect(await api.getLegalTerms()).toEqual(terms);

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/checkout/terms');
    expect(call?.init).toMatchObject({
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    expect(call?.init.body).toBeUndefined();
  });

  it('a permalink that is not https is an invalid response', async () => {
    const insecure = {
      ...terms,
      personalDataAuth: { ...terms.personalDataAuth, permalink: 'http://example.com/a.pdf' },
    };
    const script = { ...terms, endUserPolicy: { ...terms.endUserPolicy, permalink: 'javascript:alert(1)' } };
    const { api } = setup([{ json: insecure }, { json: script }]);

    await expect(api.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
    await expect(api.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
  });

  it('an empty token or a body without the contracts is an invalid response', async () => {
    const empty = { ...terms, endUserPolicy: { ...terms.endUserPolicy, token: '' } };
    const { api } = setup([{ json: empty }, { json: {} }, { json: null }]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect(await failureOf(api.getLegalTerms())).toBeInstanceOf(ConnectionError);
    }
  });

  it('a 503 of the gateway is an API error that keeps its status and request id, and no text', async () => {
    const { api } = setup([
      { status: 503, json: errorBody('PAYMENT_GATEWAY_UNAVAILABLE', undefined, 'req-9') },
    ]);

    const error = await failureOf(api.getLegalTerms());

    expect(error).toBeInstanceOf(StoreApiError);
    expect(error).toMatchObject({ status: 503, requestId: 'req-9' });
    expect(String(error)).not.toContain('No mostrar este texto.');
  });

  it('a failed fetch is a network error', async () => {
    const { api } = setup([{ fails: new TypeError('Failed to fetch') }]);

    expect(await failureOf(api.getLegalTerms())).toMatchObject({ reason: 'network' });
  });

  it('aborts the request with the caller signal', async () => {
    const { api, fetchFn } = setup([{ hangs: true }]);
    const controller = new AbortController();
    const pending = failureOf(api.getLegalTerms(controller.signal));

    controller.abort();

    expect(await pending).toMatchObject({ reason: 'network' });
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(true);
  });
});
