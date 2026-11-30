import { describe, expect, it } from '@jest/globals';

import {
  alarmName,
  functionName,
  logMetricsNamespace,
  parameterNames,
  stackName,
  tableName,
} from '../../src/config/names.js';

describe('names', () => {
  it('builds stage-scoped names', () => {
    expect(stackName('dev', 'api')).toBe('ladera-store-dev-api');
    expect(stackName('prod', 'web')).toBe('ladera-store-prod-web');
    expect(tableName('prod')).toBe('ladera-store-prod');
    expect(functionName('dev', 'reconcile')).toBe('ladera-store-dev-reconcile');
    expect(alarmName('dev', 'api-5xx')).toBe('ladera-store-dev-api-5xx');
    expect(logMetricsNamespace('dev')).toBe('LaderaStore/dev');
  });

  it('keeps parameters under /ladera-store/<stage>/', () => {
    expect(parameterNames('dev')).toEqual({
      privateKey: '/ladera-store/dev/payment-gateway/private-key',
      integritySecret: '/ladera-store/dev/payment-gateway/integrity-secret',
      eventsSecret: '/ladera-store/dev/payment-gateway/events-secret',
      originVerifySecret: '/ladera-store/dev/origin-verify-secret',
    });
  });
});
