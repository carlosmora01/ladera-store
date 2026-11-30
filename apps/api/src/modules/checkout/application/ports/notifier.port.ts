import type { TransactionStatus } from '../../domain/transaction.entity.js';

export interface Notifier {
  /** Avisa que una transacción cambió de estado. */
  transactionSettled(event: { transactionId: string; status: TransactionStatus }): Promise<void>;
}
