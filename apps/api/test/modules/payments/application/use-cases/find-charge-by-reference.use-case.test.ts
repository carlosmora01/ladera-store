import { describe, expect, it } from '@jest/globals';

import type {
  GatewayApi,
  GatewayCall,
  GatewayTransaction,
} from '../../../../../src/modules/payments/application/ports/gateway-api.port.js';
import { FindChargeByReference } from '../../../../../src/modules/payments/application/use-cases/find-charge-by-reference.use-case.js';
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

describe('FindChargeByReference', () => {
  const find = (answer: Parameters<typeof gatewayAnswering>[0]['find']) =>
    new FindChargeByReference(gatewayAnswering({ find: answer }), new MemoryLogger()).execute(
      'LAD-7K2Q9DXM4P',
    );

  it('answers the charge with that reference', async () => {
    expect(await find({ kind: 'ok', value: APPROVED })).toMatchObject({
      kind: 'found',
      chargeId: 'charge-123',
    });
  });

  it('answers absent when no charge has that reference', async () => {
    expect(await find({ kind: 'ok', value: null })).toEqual({ kind: 'absent' });
  });

  it('answers unsupported when the gateway has no lookup by reference', async () => {
    expect(await find({ kind: 'unsupported' })).toEqual({ kind: 'unsupported' });
  });

  it('answers unknown when the gateway rejects or does not answer', async () => {
    expect(await find({ kind: 'rejected', status: 401, reason: 'Bad token' })).toEqual({ kind: 'unknown' });
    expect(await find({ kind: 'unavailable' })).toEqual({ kind: 'unknown' });
  });
});
