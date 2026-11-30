import { describe, expect, it } from '@jest/globals';

import { LogNotifier } from '../../../../../../src/modules/checkout/adapters/out/notifications/log.notifier.js';
import { MemoryLogger } from '../../../../../support/memory.logger.js';

describe('LogNotifier', () => {
  it('logs the fact with the transaction id and the status, and nothing personal', async () => {
    const logger = new MemoryLogger();

    await new LogNotifier(logger).transactionSettled({ transactionId: 'tx-1', status: 'APPROVED' });

    expect(logger.entries).toEqual([
      {
        level: 'info',
        message: 'Transaction settled',
        context: { transactionId: 'tx-1', status: 'APPROVED' },
      },
    ]);
  });
});
