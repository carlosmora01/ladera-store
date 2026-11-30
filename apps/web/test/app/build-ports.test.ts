import { describe, expect, it, jest } from '@jest/globals';

import { buildPorts } from '../../src/app/build-ports';
import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { PUBLIC_SANDBOX_KEY_PREFIXES, type WebConfig } from '../../src/config/web-config';
import { scriptedFetch } from '../support/scripted-fetch';

const NOW = Date.parse('2026-11-30T15:00:00Z');

const fakeConfig: WebConfig = {
  mode: 'development',
  storeApi: { kind: 'fake' },
  paymentGateway: { kind: 'fake' },
};

describe('buildPorts', () => {
  it('picks http or fake adapters by config', async () => {
    const fetch = jest.fn<() => Promise<Response>>().mockRejectedValue(new Error('no network'));
    const storage = memoryStorage();

    const fake = buildPorts(fakeConfig, { fetch, storage, now: () => NOW });
    expect(await fake.storeApi.listProducts()).toHaveLength(FAKE_CATALOG.length);
    expect((await fake.paymentGateway.getLegalTerms()).endUserPolicy.token).toBe('fake-end-user-policy');
    expect(fetch).not.toHaveBeenCalled();

    const scripted = scriptedFetch([{ json: [] }, { json: { data: {} } }]);
    const http = buildPorts(
      {
        mode: 'production',
        storeApi: { kind: 'http', baseUrl: '/api/v1' },
        paymentGateway: {
          kind: 'http',
          baseUrl: 'https://gateway.example.invalid/v1',
          publicKey: `${PUBLIC_SANDBOX_KEY_PREFIXES[0]}x`,
        },
      },
      { fetch: scripted, storage, now: () => NOW },
    );
    await http.storeApi.listProducts();
    await expect(http.paymentGateway.getLegalTerms()).rejects.toThrow();

    expect(scripted.calls[0]?.url).toBe('/api/v1/products');
    expect(scripted.calls[1]?.url).toBe(
      `https://gateway.example.invalid/v1/merchants/${PUBLIC_SANDBOX_KEY_PREFIXES[0]}x`,
    );
  });

  it('mixes a real store API with a fake gateway when the config says so', async () => {
    const scripted = scriptedFetch([{ json: [] }]);
    const ports = buildPorts(
      {
        mode: 'development',
        storeApi: { kind: 'http', baseUrl: '/api/v1' },
        paymentGateway: { kind: 'fake' },
      },
      { fetch: scripted, storage: memoryStorage(), now: () => NOW },
    );

    await ports.storeApi.listProducts();
    expect((await ports.paymentGateway.getLegalTerms()).personalDataAuth.token).toBe(
      'fake-personal-data-auth',
    );
    expect(scripted.calls).toHaveLength(1);
  });
});
