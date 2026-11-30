import { RetentionDays } from 'aws-cdk-lib/aws-logs';
import { describe, expect, it } from '@jest/globals';

import { STAGES } from '../../src/config/names.js';
import { SENSITIVE_ROUTES, STAGE_SETTINGS } from '../../src/config/stage-settings.js';

describe('stage settings', () => {
  it('keeps logs two weeks in dev and one month in prod', () => {
    expect(STAGE_SETTINGS.dev.logRetention).toBe(RetentionDays.TWO_WEEKS);
    expect(STAGE_SETTINGS.prod.logRetention).toBe(RetentionDays.ONE_MONTH);
  });

  it('protects the table and the stacks only in prod', () => {
    expect(STAGE_SETTINGS.dev).toMatchObject({
      tableDeletionProtection: false,
      terminationProtection: false,
    });
    expect(STAGE_SETTINGS.prod).toMatchObject({ tableDeletionProtection: true, terminationProtection: true });
  });

  it('throttles the API to 10 rps and the sensitive routes to 2 rps in every stage', () => {
    for (const stage of STAGES) {
      expect(STAGE_SETTINGS[stage].apiThrottle).toEqual({ rateLimit: 10, burstLimit: 20 });
      expect(STAGE_SETTINGS[stage].sensitiveRouteThrottle).toEqual({ rateLimit: 2, burstLimit: 5 });
    }
  });

  it('lists the two payment routes as sensitive', () => {
    expect(SENSITIVE_ROUTES).toEqual(['POST /api/v1/transactions', 'POST /api/v1/transactions/lookup']);
  });
});
