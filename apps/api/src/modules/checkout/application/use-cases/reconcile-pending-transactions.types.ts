import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { ChargeLookup, PaymentGateway } from '../ports/payment-gateway.port.js';
import type { TransactionRepository } from '../ports/transaction-repository.port.js';
import type { SettleTransaction } from './settle-transaction.use-case.js';

export interface ReconcileSummary {
  readonly checked: number;
  readonly settled: number;
  readonly closed: number;
  readonly alerts: number;
}

export interface ReconcileDeps {
  readonly transactions: TransactionRepository;
  readonly gateway: PaymentGateway;
  readonly settle: SettleTransaction;
  readonly clock: Clock;
  readonly logger: Logger;
}

export type Review = 'settled' | 'closed' | 'alert' | 'none';

export type Found = Extract<ChargeLookup, { kind: 'found' }>;
