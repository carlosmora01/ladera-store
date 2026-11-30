import { describe, expect, it } from '@jest/globals';

import { InvalidWebConfig, parseWebConfig, PUBLIC_SANDBOX_KEY_PREFIXES } from '../../src/config/web-config';

const LIVE_KEY_PREFIX = 'pub_prod_';
const KEY = `${PUBLIC_SANDBOX_KEY_PREFIXES[0]}not-a-real-key`;
const GATEWAY = {
  VITE_PAYMENT_GATEWAY_BASE_URL: 'https://sandbox.test/v1',
  VITE_PAYMENT_GATEWAY_PUBLIC_KEY: KEY,
};

function invalidVariables(env: Record<string, unknown>, mode: string): readonly string[] {
  try {
    parseWebConfig(env, mode);
  } catch (error: unknown) {
    if (error instanceof InvalidWebConfig) return error.variables;
    throw error;
  }
  throw new Error('The configuration was expected to be invalid');
}

describe('outside production', () => {
  it('defaults to fakes outside production', () => {
    for (const mode of ['development', 'ci', 'test']) {
      expect(parseWebConfig({}, mode)).toEqual({
        mode,
        storeApi: { kind: 'fake' },
        paymentGateway: { kind: 'fake' },
      });
    }
  });

  it('defaults VITE_API_BASE_URL to /api/v1', () => {
    const config = parseWebConfig({ VITE_STORE_API: 'http', VITE_PAYMENT_GATEWAY: 'fake' }, 'development');

    expect(config.storeApi).toEqual({ kind: 'http', baseUrl: '/api/v1' });
    expect(config.paymentGateway).toEqual({ kind: 'fake' });
  });

  it('takes the API base from VITE_API_BASE_URL and strips a trailing slash', () => {
    const env = { VITE_STORE_API: 'http', VITE_PAYMENT_GATEWAY: 'fake' };

    expect(
      parseWebConfig({ ...env, VITE_API_BASE_URL: 'http://localhost:3000/api/v1/' }, 'development').storeApi,
    ).toEqual({
      kind: 'http',
      baseUrl: 'http://localhost:3000/api/v1',
    });
  });

  it('the gateway follows the API adapter unless it is set', () => {
    expect(parseWebConfig({ VITE_STORE_API: 'http', ...GATEWAY }, 'development').paymentGateway).toEqual({
      kind: 'http',
      baseUrl: 'https://sandbox.test/v1',
      publicKey: KEY,
    });
    expect(invalidVariables({ VITE_STORE_API: 'http' }, 'development')).toEqual([
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
  });

  it('accepts a local http gateway but still wants a public sandbox key', () => {
    const local = { VITE_PAYMENT_GATEWAY: 'http', VITE_PAYMENT_GATEWAY_BASE_URL: 'http://localhost:4010/v1' };

    expect(
      parseWebConfig({ ...local, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: KEY }, 'development').paymentGateway,
    ).toMatchObject({
      kind: 'http',
      baseUrl: 'http://localhost:4010/v1',
    });
    expect(
      invalidVariables({ ...local, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: 'wrong-prefix-key' }, 'development'),
    ).toEqual(['VITE_PAYMENT_GATEWAY_PUBLIC_KEY']);
  });

  it('rejects an adapter that is neither http nor fake', () => {
    expect(invalidVariables({ VITE_STORE_API: 'mock' }, 'development')).toEqual(['VITE_STORE_API']);
    expect(invalidVariables({ VITE_PAYMENT_GATEWAY: 'mock' }, 'development')).toEqual([
      'VITE_PAYMENT_GATEWAY',
    ]);
  });

  it('ignores blank values and values that are not text', () => {
    expect(
      parseWebConfig(
        { VITE_STORE_API: '  ', VITE_API_BASE_URL: undefined, VITE_PAYMENT_GATEWAY: 7 },
        'development',
      ),
    ).toEqual({
      mode: 'development',
      storeApi: { kind: 'fake' },
      paymentGateway: { kind: 'fake' },
    });
  });
});

describe('production', () => {
  it('production requires http adapters and both gateway variables', () => {
    expect(invalidVariables({}, 'production')).toEqual([
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    expect(invalidVariables({ VITE_STORE_API: 'fake', VITE_PAYMENT_GATEWAY: 'fake' }, 'production')).toEqual([
      'VITE_STORE_API',
      'VITE_PAYMENT_GATEWAY',
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);

    expect(parseWebConfig(GATEWAY, 'production')).toEqual({
      mode: 'production',
      storeApi: { kind: 'http', baseUrl: '/api/v1' },
      paymentGateway: { kind: 'http', baseUrl: 'https://sandbox.test/v1', publicKey: KEY },
    });
  });

  it('rejects a non-https URL', () => {
    expect(
      invalidVariables({ ...GATEWAY, VITE_PAYMENT_GATEWAY_BASE_URL: 'http://sandbox.test/v1' }, 'production'),
    ).toEqual(['VITE_PAYMENT_GATEWAY_BASE_URL']);
    expect(
      invalidVariables({ ...GATEWAY, VITE_PAYMENT_GATEWAY_BASE_URL: 'sandbox.test/v1' }, 'production'),
    ).toEqual(['VITE_PAYMENT_GATEWAY_BASE_URL']);
  });

  it.each(PUBLIC_SANDBOX_KEY_PREFIXES)('accepts a key with the sandbox prefix %s in production', (prefix) => {
    const env = { ...GATEWAY, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: `${prefix}not-a-real-key` };

    expect(parseWebConfig(env, 'production').paymentGateway).toMatchObject({
      kind: 'http',
      publicKey: `${prefix}not-a-real-key`,
    });
  });

  it('still rejects a live key in production', () => {
    const env = { ...GATEWAY, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: `${LIVE_KEY_PREFIX}not-a-real-key` };

    expect(invalidVariables(env, 'production')).toEqual(['VITE_PAYMENT_GATEWAY_PUBLIC_KEY']);
  });

  it('rejects a key without the public sandbox prefix without echoing it', () => {
    const env = { ...GATEWAY, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: 'not-a-public-key' };

    expect(invalidVariables(env, 'production')).toEqual(['VITE_PAYMENT_GATEWAY_PUBLIC_KEY']);
    const error = (() => {
      try {
        parseWebConfig(env, 'production');
      } catch (caught: unknown) {
        return caught;
      }
      return undefined;
    })();
    expect(error).toBeInstanceOf(InvalidWebConfig);
    const text = `${String(error)} ${JSON.stringify(error)} ${error instanceof Error ? (error.stack ?? '') : ''}`;
    expect(text).toContain('VITE_PAYMENT_GATEWAY_PUBLIC_KEY');
    expect(text).not.toContain('not-a-public-key');
  });

  it('requires the gateway base to end in /v1 and strips a trailing slash', () => {
    const base = (value: string) => ({ ...GATEWAY, VITE_PAYMENT_GATEWAY_BASE_URL: value });

    expect(parseWebConfig(base('https://sandbox.test/v1/'), 'production').paymentGateway).toMatchObject({
      baseUrl: 'https://sandbox.test/v1',
    });
    for (const rejected of [
      'https://sandbox.test',
      'https://sandbox.test/',
      'https://sandbox.test/v2',
      'https://sandbox.test/v1/extra',
      'https://sandbox.test/v1?x=1',
    ]) {
      expect(invalidVariables(base(rejected), 'production')).toEqual(['VITE_PAYMENT_GATEWAY_BASE_URL']);
    }
  });

  it('production rejects an absolute VITE_API_BASE_URL', () => {
    expect(
      invalidVariables({ ...GATEWAY, VITE_API_BASE_URL: 'https://api.test/api/v1' }, 'production'),
    ).toEqual(['VITE_API_BASE_URL']);
    expect(invalidVariables({ ...GATEWAY, VITE_API_BASE_URL: 'api/v1' }, 'production')).toEqual([
      'VITE_API_BASE_URL',
    ]);
    expect(invalidVariables({ ...GATEWAY, VITE_API_BASE_URL: '//api.test/api/v1' }, 'production')).toEqual([
      'VITE_API_BASE_URL',
    ]);
    expect(parseWebConfig({ ...GATEWAY, VITE_API_BASE_URL: '/api/v1/' }, 'production').storeApi).toEqual({
      kind: 'http',
      baseUrl: '/api/v1',
    });
  });

  it('validates both gateway variables even when the gateway adapter is fake', () => {
    const fakeGateway = { VITE_PAYMENT_GATEWAY: 'fake' };

    expect(invalidVariables(fakeGateway, 'production')).toEqual([
      'VITE_PAYMENT_GATEWAY',
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    expect(
      invalidVariables({ ...fakeGateway, ...GATEWAY, VITE_PAYMENT_GATEWAY_PUBLIC_KEY: 'x' }, 'production'),
    ).toEqual(['VITE_PAYMENT_GATEWAY', 'VITE_PAYMENT_GATEWAY_PUBLIC_KEY']);
    expect(invalidVariables({ ...fakeGateway, ...GATEWAY }, 'production')).toEqual(['VITE_PAYMENT_GATEWAY']);
  });

  it('reports an adapter that is not http or fake together with the missing gateway variables', () => {
    expect(invalidVariables({ VITE_STORE_API: 'mock' }, 'production')).toEqual([
      'VITE_STORE_API',
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    expect(
      invalidVariables({ VITE_STORE_API: 'mock', VITE_PAYMENT_GATEWAY: 'banana' }, 'development'),
    ).toEqual(['VITE_STORE_API', 'VITE_PAYMENT_GATEWAY']);
  });

  it('lists every invalid variable in a fixed order and nothing else', () => {
    const env = {
      VITE_PAYMENT_GATEWAY_PUBLIC_KEY: 'x',
      VITE_PAYMENT_GATEWAY_BASE_URL: 'http://x.test',
      VITE_API_BASE_URL: 'https://api.test',
      VITE_PAYMENT_GATEWAY: 'fake',
      VITE_STORE_API: 'fake',
    };

    expect(invalidVariables(env, 'production')).toEqual([
      'VITE_STORE_API',
      'VITE_API_BASE_URL',
      'VITE_PAYMENT_GATEWAY',
      'VITE_PAYMENT_GATEWAY_BASE_URL',
      'VITE_PAYMENT_GATEWAY_PUBLIC_KEY',
    ]);
    const error = new InvalidWebConfig(['VITE_STORE_API']);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('InvalidWebConfig');
    expect(error.message).toBe('Invalid web configuration: VITE_STORE_API');
  });
});
