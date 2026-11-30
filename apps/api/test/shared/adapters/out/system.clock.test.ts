import { describe, expect, it } from '@jest/globals';

import { SystemClock } from '../../../../src/shared/adapters/out/system.clock.js';

describe('SystemClock', () => {
  it('answers the current time', () => {
    const before = Date.now();

    const now = new SystemClock().now().getTime();

    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});
