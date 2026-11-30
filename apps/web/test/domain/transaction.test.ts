import { describe, expect, it } from '@jest/globals';

import { isFinalStatus, type TransactionStatus } from '../../src/domain/transaction';

describe('isFinalStatus', () => {
  it('is false only while the payment is pending', () => {
    const final: TransactionStatus[] = ['APPROVED', 'DECLINED', 'ERROR', 'VOIDED'];
    expect(isFinalStatus('PENDING')).toBe(false);
    for (const status of final) {
      expect(isFinalStatus(status)).toBe(true);
    }
  });
});
