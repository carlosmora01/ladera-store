import { describe, expect, it } from '@jest/globals';

import type {
  GatewayApi,
  GatewayCall,
  GatewayTransaction,
} from '../../../../../src/modules/payments/application/ports/gateway-api.port.js';
import { FetchCharge } from '../../../../../src/modules/payments/application/use-cases/fetch-charge.use-case.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

const APPROVED: GatewayTransaction = {
  id: 'charge-123',
  reference: 'LAD-7K2Q9DXM4P',
  status: 'APPROVED',
  card: { brand: 'VISA', last4: '4242' },
};

// Una pasarela que responde lo que la prueba le diga.
function gatewayAnswering(answers: {
  get?: GatewayCall<GatewayTransaction>;
  find?: GatewayCall<GatewayTransaction | null> | { kind: 'unsupported' };
}): GatewayApi {
  return {
    getMerchantTerms: () => Promise.reject(new Error('not used')),
    createTransaction: () => Promise.reject(new Error('not used')),
    getTransaction: () => Promise.resolve(answers.get ?? { kind: 'unavailable' }),
    findByReference: () => Promise.resolve(answers.find ?? { kind: 'unavailable' }),
  };
}

describe('FetchCharge', () => {
  it('answers the charge it found', async () => {
    const fetchCharge = new FetchCharge(
      gatewayAnswering({ get: { kind: 'ok', value: APPROVED } }),
      new MemoryLogger(),
    );

    expect(await fetchCharge.execute('charge-123')).toEqual({
      kind: 'found',
      chargeId: 'charge-123',
      status: 'APPROVED',
      card: { brand: 'VISA', last4: '4242' },
    });
  });

  it('answers absent when the gateway does not know the charge', async () => {
    const gateway = gatewayAnswering({ get: { kind: 'rejected', status: 404, reason: 'Not found' } });

    expect(await new FetchCharge(gateway, new MemoryLogger()).execute('charge-123')).toEqual({
      kind: 'absent',
    });
  });

  it('answers unknown, with a warning, for another rejection or an unavailable gateway', async () => {
    const logger = new MemoryLogger();
    const rejected = gatewayAnswering({ get: { kind: 'rejected', status: 401, reason: 'Bad token' } });

    expect(await new FetchCharge(rejected, logger).execute('charge-123')).toEqual({ kind: 'unknown' });
    expect(await new FetchCharge(gatewayAnswering({}), logger).execute('charge-123')).toEqual({
      kind: 'unknown',
    });
    expect(logger.at('warn')).toEqual([
      expect.objectContaining({ message: 'payment gateway rejected a lookup', context: { status: 401 } }),
    ]);
  });

  it('maps a malformed answer to unknown', async () => {
    const logger = new MemoryLogger();
    const malformed: GatewayApi = {
      ...gatewayAnswering({}),
      getTransaction: () =>
        Promise.reject(new Error('Unexpected response from the payment gateway (data.status).')),
    };

    expect(await new FetchCharge(malformed, logger).execute('charge-123')).toEqual({ kind: 'unknown' });
    expect(logger.at('warn')).toEqual([
      {
        level: 'warn',
        message: 'payment gateway gave an unusable answer to a lookup',
        context: {
          chargeId: 'charge-123',
          error: 'Unexpected response from the payment gateway (data.status).',
        },
      },
    ]);
  });
});
