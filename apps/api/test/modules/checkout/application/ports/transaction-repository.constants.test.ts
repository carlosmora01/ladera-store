import { describe, expect, it } from '@jest/globals';

import { TRANSACTION_WRITE_TAGS } from '../../../../../src/modules/checkout/application/ports/transaction-repository.constants.js';

describe('TRANSACTION_WRITE_TAGS', () => {
  it('are the labels a conflicting write reports', () => {
    expect(TRANSACTION_WRITE_TAGS).toEqual({
      transaction: 'transaction',
      reference: 'reference',
      idempotency: 'idempotency',
      version: 'transaction-version',
    });
  });
});
