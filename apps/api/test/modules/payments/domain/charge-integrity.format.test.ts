import { describe, expect, it } from '@jest/globals';

import { integrityPayload } from '../../../../src/modules/payments/domain/charge-integrity.format.js';

describe('integrityPayload', () => {
  it('integrityPayload concatenates reference, amount, currency', () => {
    expect(
      integrityPayload({ reference: 'LAD-7K2Q9DXM4P', amountInCents: 32_790_000, currency: 'COP' }),
    ).toBe('LAD-7K2Q9DXM4P32790000COP');
  });
});
