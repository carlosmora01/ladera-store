import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { HttpGatewayApi } from '../../../../../../src/modules/payments/adapters/out/gateway/http-gateway.api.js';
import { startGatewayStub, type GatewayStub } from '../../../../../support/gateway-stub.server.js';
import { TEST_PUBLIC_KEY } from '../../../payments.fixtures.js';

const MERCHANT = {
  data: {
    name: 'Ladera Store',
    presigned_acceptance: {
      acceptance_token: 'end-user-token-for-tests',
      permalink: 'https://legal.example.com/end-user-policy.pdf',
      type: 'END_USER_POLICY',
    },
    presigned_personal_data_auth: {
      acceptance_token: 'personal-data-token-for-tests',
      permalink: 'https://legal.example.com/personal-data.pdf',
      type: 'PERSONAL_DATA_AUTH',
    },
  },
};

describe('HttpGatewayApi.getMerchantTerms against a local gateway stub', () => {
  let stub: GatewayStub;
  let api: HttpGatewayApi;

  const withPermalink = (permalink: unknown) => ({
    data: {
      ...MERCHANT.data,
      presigned_acceptance: { ...MERCHANT.data.presigned_acceptance, permalink },
    },
  });

  beforeEach(async () => {
    stub = await startGatewayStub();
    api = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      // La consulta de términos no usa la llave privada.
      secrets: { privateKey: () => Promise.reject(new Error('the private key is not needed')) },
      timeoutMs: 5_000,
    });
  });

  afterEach(async () => {
    await stub.close();
  });

  it('asks GET /merchants/info with the public key and no Authorization header', async () => {
    stub.reply({ status: 200, body: MERCHANT });

    const result = await api.getMerchantTerms();

    expect(result).toEqual({
      kind: 'ok',
      value: {
        endUserPolicy: {
          token: 'end-user-token-for-tests',
          permalink: 'https://legal.example.com/end-user-policy.pdf',
        },
        personalDataAuth: {
          token: 'personal-data-token-for-tests',
          permalink: 'https://legal.example.com/personal-data.pdf',
        },
      },
    });
    expect(stub.requests).toEqual([
      expect.objectContaining({ method: 'GET', url: '/v1/merchants/info', body: undefined }),
    ]);
    expect(stub.requests[0]?.headers).toMatchObject({
      'x-merchant-public-key': TEST_PUBLIC_KEY,
      accept: 'application/json',
    });
    expect(stub.requests[0]?.headers).not.toHaveProperty('authorization');
  });

  it('asks for new tokens on every call', async () => {
    stub.reply(
      { status: 200, body: MERCHANT },
      {
        status: 200,
        body: {
          data: {
            ...MERCHANT.data,
            presigned_acceptance: {
              ...MERCHANT.data.presigned_acceptance,
              acceptance_token: 'another-token-for-tests',
            },
          },
        },
      },
    );

    const first = await api.getMerchantTerms();
    const second = await api.getMerchantTerms();

    expect(stub.requests).toHaveLength(2);
    expect(first).toMatchObject({ value: { endUserPolicy: { token: 'end-user-token-for-tests' } } });
    expect(second).toMatchObject({ value: { endUserPolicy: { token: 'another-token-for-tests' } } });
  });

  it.each([
    ['an http permalink', withPermalink('http://legal.example.com/end-user-policy.pdf')],
    ['a permalink that is not a URL', withPermalink('end-user-policy')],
    ['a javascript permalink', withPermalink('javascript:alert(1)')],
    ['a missing permalink', withPermalink(undefined)],
    [
      'an empty token',
      {
        data: {
          ...MERCHANT.data,
          presigned_personal_data_auth: {
            ...MERCHANT.data.presigned_personal_data_auth,
            acceptance_token: '',
          },
        },
      },
    ],
    [
      'a body without the personal data authorization',
      { data: { presigned_acceptance: MERCHANT.data.presigned_acceptance } },
    ],
    ['an empty object', {}],
  ])('throws on %s, without repeating the values', async (_name, body) => {
    stub.reply({ status: 200, body });

    const failure = await api.getMerchantTerms().then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toMatch(/^Unexpected response from the payment gateway \(/);
    expect((failure as Error).message).not.toMatch(/example\.com|for-tests|javascript/);
  });

  it('throws on an answer that is not JSON', async () => {
    stub.reply({ status: 200, raw: '<html>not json</html>' });

    await expect(api.getMerchantTerms()).rejects.toThrow('Unexpected response from the payment gateway');
  });

  it('answers a 4xx as rejected and a 5xx as unavailable', async () => {
    stub.reply(
      { status: 401, body: { error: { type: 'INVALID_ACCESS_TOKEN', reason: 'Bad key' } } },
      { status: 404, raw: 'not json' },
      { status: 503, body: {} },
    );

    expect(await api.getMerchantTerms()).toEqual({ kind: 'rejected', status: 401, reason: 'Bad key' });
    expect(await api.getMerchantTerms()).toEqual({ kind: 'rejected', status: 404, reason: 'HTTP 404' });
    expect(await api.getMerchantTerms()).toEqual({ kind: 'unavailable' });
  });

  it('answers a timeout or a network failure as unavailable', async () => {
    const impatient = new HttpGatewayApi({
      baseUrl: stub.baseUrl,
      publicKey: TEST_PUBLIC_KEY,
      secrets: { privateKey: () => Promise.resolve('unused') },
      timeoutMs: 100,
    });
    const unreachable = new HttpGatewayApi({
      baseUrl: 'http://127.0.0.1:1/v1',
      publicKey: TEST_PUBLIC_KEY,
      secrets: { privateKey: () => Promise.resolve('unused') },
      timeoutMs: 1_000,
    });
    stub.reply({ status: 200, body: MERCHANT, delayMs: 10_000 });

    expect(await impatient.getMerchantTerms()).toEqual({ kind: 'unavailable' });
    expect(await unreachable.getMerchantTerms()).toEqual({ kind: 'unavailable' });
  });
});
