import type { Logger } from '../../../../../shared/application/ports/logger.port.js';
import type { Notifier } from '../../../application/ports/notifier.port.js';
import type { TransactionStatus } from '../../../domain/transaction-settlement.types.js';

/** Solo registra el hecho, sin datos personales. */
export class LogNotifier implements Notifier {
  constructor(private readonly logger: Logger) {}

  transactionSettled(event: { transactionId: string; status: TransactionStatus }): Promise<void> {
    this.logger.info('Transaction settled', { transactionId: event.transactionId, status: event.status });
    return Promise.resolve();
  }
}
