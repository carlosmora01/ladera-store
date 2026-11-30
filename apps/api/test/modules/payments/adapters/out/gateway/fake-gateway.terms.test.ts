import { describe, expect, it } from '@jest/globals';

import { FakeGatewayApi } from '../../../../../../src/modules/payments/adapters/out/gateway/fake-gateway.api.js';
import { FixedClock } from '../../../../../support/fixed.clock.js';

describe('FakeGatewayApi.getMerchantTerms', () => {
  it('gives fresh tokens on every call, with https example permalinks', async () => {
    const gateway = new FakeGatewayApi(new FixedClock());

    const first = await gateway.getMerchantTerms();
    const second = await gateway.getMerchantTerms();

    expect(first).toEqual({
      kind: 'ok',
      value: {
        endUserPolicy: { token: 'fake-end-user-policy-1', permalink: expect.stringMatching(/^https:\/\//) },
        personalDataAuth: {
          token: 'fake-personal-data-auth-1',
          permalink: expect.stringMatching(/^https:\/\//),
        },
      },
    });
    expect(second).toMatchObject({
      value: {
        endUserPolicy: { token: 'fake-end-user-policy-2' },
        personalDataAuth: { token: 'fake-personal-data-auth-2' },
      },
    });
  });
});
