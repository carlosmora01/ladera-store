import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { PaymentGateway } from '../ports/payment-gateway.port.js';
import type { TransactionRepository } from '../ports/transaction-repository.port.js';
import type { SettleTransaction } from './settle-transaction.use-case.js';

export interface GetTransactionDeps {
  readonly transactions: TransactionRepository;
  readonly gateway: PaymentGateway;
  readonly settle: SettleTransaction;
  readonly clock: Clock;
}
