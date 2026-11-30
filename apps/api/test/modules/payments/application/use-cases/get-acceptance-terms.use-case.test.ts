import { describe, expect, it } from '@jest/globals';

import type {
  AcceptanceTerms,
  GatewayApi,
  GatewayCall,
} from '../../../../../src/modules/payments/application/ports/gateway-api.port.js';
import { GetAcceptanceTerms } from '../../../../../src/modules/payments/application/use-cases/get-acceptance-terms.use-case.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

const TERMS: AcceptanceTerms = {
  endUserPolicy: { token: 'end-user-token-for-tests', permalink: 'https://legal.example.com/policy' },
  personalDataAuth: { token: 'personal-token-for-tests', permalink: 'https://legal.example.com/data' },
};

function gatewayGiving(terms: () => Promise<GatewayCall<AcceptanceTerms>>): GatewayApi {
  return {
    getMerchantTerms: terms,
    createTransaction: () => Promise.reject(new Error('not used')),
    getTransaction: () => Promise.reject(new Error('not used')),
    findByReference: () => Promise.reject(new Error('not used')),
  };
}

const UNAVAILABLE = {
  ok: false,
  error: {
    code: 'PAYMENT_GATEWAY_UNAVAILABLE',
    kind: 'unavailable',
    message: 'The payment gateway is unavailable. Try again later.',
  },
};

describe('GetAcceptanceTerms', () => {
  it('answers the terms the gateway gave', async () => {
    const getTerms = new GetAcceptanceTerms(
      gatewayGiving(() => Promise.resolve({ kind: 'ok', value: TERMS })),
      new MemoryLogger(),
    );

    expect(await getTerms.execute()).toEqual({ ok: true, value: TERMS });
  });

  it('asks the gateway on every call, so the tokens are never reused', async () => {
    let calls = 0;
    const getTerms = new GetAcceptanceTerms(
      gatewayGiving(() => {
        calls += 1;
        return Promise.resolve({
          kind: 'ok',
          value: { ...TERMS, endUserPolicy: { ...TERMS.endUserPolicy, token: `token-${String(calls)}` } },
        });
      }),
      new MemoryLogger(),
    );

    const first = await getTerms.execute();
    const second = await getTerms.execute();

    expect(first).toMatchObject({ value: { endUserPolicy: { token: 'token-1' } } });
    expect(second).toMatchObject({ value: { endUserPolicy: { token: 'token-2' } } });
  });

  it('answers a rejection as PAYMENT_GATEWAY_UNAVAILABLE and logs only the status', async () => {
    const logger = new MemoryLogger();
    const getTerms = new GetAcceptanceTerms(
      gatewayGiving(() =>
        Promise.resolve({ kind: 'rejected', status: 401, reason: 'Bad key for-the-gateway-only' }),
      ),
      logger,
    );

    expect(await getTerms.execute()).toEqual(UNAVAILABLE);
    expect(logger.at('warn')[0]?.context).toEqual({ outcome: 'rejected', status: 401 });
    expect(JSON.stringify(logger.entries)).not.toContain('for-the-gateway-only');
  });

  it('answers an unavailable gateway as PAYMENT_GATEWAY_UNAVAILABLE', async () => {
    const logger = new MemoryLogger();
    const getTerms = new GetAcceptanceTerms(
      gatewayGiving(() => Promise.resolve({ kind: 'unavailable' })),
      logger,
    );

    expect(await getTerms.execute()).toEqual(UNAVAILABLE);
    expect(logger.at('warn')[0]?.context).toEqual({ outcome: 'unavailable' });
  });

  it('answers an unreadable gateway answer as PAYMENT_GATEWAY_UNAVAILABLE without logging its text', async () => {
    const logger = new MemoryLogger();
    const getTerms = new GetAcceptanceTerms(
      gatewayGiving(() => Promise.reject(new Error('Unexpected response (token-in-the-text)'))),
      logger,
    );

    expect(await getTerms.execute()).toEqual(UNAVAILABLE);
    expect(logger.at('warn')[0]?.context).toEqual({ error: 'Error' });
    expect(JSON.stringify(logger.entries)).not.toContain('token-in-the-text');
  });
});
