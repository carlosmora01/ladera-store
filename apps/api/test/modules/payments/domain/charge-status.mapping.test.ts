import { describe, expect, it } from '@jest/globals';

import {
  isFinalStatus,
  toGatewayStatus,
} from '../../../../src/modules/payments/domain/charge-status.mapping.js';

describe('charge status mapping', () => {
  it('toGatewayStatus maps the five statuses and rejects others', () => {
    expect(['PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR'].map(toGatewayStatus)).toEqual([
      'PENDING',
      'APPROVED',
      'DECLINED',
      'VOIDED',
      'ERROR',
    ]);
    expect(toGatewayStatus('approved')).toBeNull();
    expect(toGatewayStatus('REFUNDED')).toBeNull();
    expect(toGatewayStatus('')).toBeNull();
  });

  it('every status but PENDING is final', () => {
    expect(isFinalStatus('PENDING')).toBe(false);
    expect(
      (['APPROVED', 'DECLINED', 'VOIDED', 'ERROR'] as const).every((status) => isFinalStatus(status)),
    ).toBe(true);
  });
});
