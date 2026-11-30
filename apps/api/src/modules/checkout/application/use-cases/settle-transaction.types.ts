import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unit-of-work.port.js';
import type { Transaction } from '../../domain/transaction.entity.js';
import type { ClosedBy, SettlementEffects } from '../../domain/transaction-settlement.types.js';
import type { CardSummary } from '../../domain/transaction.types.js';
import type { Notifier } from '../ports/notifier.port.js';
import type { GatewayStatus } from '../ports/payment-gateway.port.js';
import type { StockReservations } from '../ports/stock-reservations.port.js';
import type { StoredTransaction, TransactionRepository } from '../ports/transaction-repository.port.js';

export interface SettleInput {
  readonly reference?: string;
  readonly chargeId?: string;
  readonly status: Exclude<GatewayStatus, 'PENDING'>;
  readonly card?: CardSummary;
  /** Por omisión cierra la pasarela; la tienda solo cierra como ERROR. */
  readonly closedBy?: ClosedBy;
  readonly reason?: string;
}

export interface Resolution {
  readonly stored: StoredTransaction;
  readonly changed: boolean;
}

export interface SettleTransactionDeps {
  readonly transactions: TransactionRepository;
  readonly unitOfWork: UnitOfWork;
  readonly stock: StockReservations;
  readonly notifier: Notifier;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

export interface Lookup {
  readonly reference?: string;
  readonly chargeId?: string;
}

export interface Change {
  readonly transaction: Transaction;
  readonly effects: SettlementEffects;
}
