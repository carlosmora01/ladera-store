import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import { AsyncResult } from '../../../../shared/domain/result.js';
import {
  RECONCILE_AFTER_MS,
  RECONCILE_RECHECK_MS,
  UNCHARGED_CLOSE_AFTER_MS,
  UNCHARGED_LOOKUP_AFTER_MS,
} from '../../domain/checkout.constants.js';
import type { Transaction } from '../../domain/transaction.entity.js';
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

type Review = 'settled' | 'closed' | 'alert' | 'none';

// Cuántas páginas de pendientes recorre un barrido, a lo sumo.
const MAX_PAGES = 10;
type Found = Extract<ChargeLookup, { kind: 'found' }>;

/** El barrido: pregunta a la pasarela por las pendientes viejas y las resuelve. */
export class ReconcilePendingTransactions {
  constructor(private readonly deps: ReconcileDeps) {}

  execute({ limit }: { limit: number }): AsyncResult<ReconcileSummary, never> {
    return AsyncResult.ok(undefined).map(() => this.sweep(limit));
  }

  // Recorre las pendientes de la más vieja a la más nueva y revisa hasta `limit` que toquen.
  private async sweep(limit: number): Promise<ReconcileSummary> {
    const now = this.deps.clock.now();
    const createdBefore = new Date(now.getTime() - RECONCILE_AFTER_MS);
    const tally: Record<Review, number> = { settled: 0, closed: 0, alert: 0, none: 0 };
    let checked = 0;
    let after: Transaction | undefined;
    for (let page = 0; page < MAX_PAGES && checked < limit; page += 1) {
      const pending = await this.deps.transactions.listPending(createdBefore, limit, after);
      for (const transaction of pending) {
        if (checked === limit) break;
        if (!(await this.isDue(transaction, now))) continue;
        checked += 1;
        tally[await this.review(transaction, now)] += 1;
      }
      if (pending.length < limit) break;
      after = pending.at(-1);
    }
    return { checked, settled: tally.settled, closed: tally.closed, alerts: tally.alert };
  }

  // Toca si ya se puede consultar y nadie la consultó hace menos de `RECONCILE_RECHECK_MS`.
  private async isDue(transaction: Transaction, now: Date): Promise<boolean> {
    const age = now.getTime() - transaction.createdAt.getTime();
    if (transaction.chargeId === null && age <= UNCHARGED_LOOKUP_AFTER_MS) return false;
    return this.deps.transactions.claimGatewayCheck(transaction.id, now, RECONCILE_RECHECK_MS);
  }

  // Registra el fallo de una transacción y sigue con las demás.
  private async review(transaction: Transaction, now: Date): Promise<Review> {
    try {
      return transaction.chargeId === null
        ? await this.reviewWithoutCharge(transaction, now)
        : await this.reviewCharged(transaction, transaction.chargeId);
    } catch (error) {
      this.deps.logger.error('Reconciling a pending transaction failed', {
        transactionId: transaction.id,
        error: error instanceof Error ? error.name : 'unknown',
      });
      return 'alert';
    }
  }

  private async reviewCharged(transaction: Transaction, chargeId: string): Promise<Review> {
    const lookup = await this.deps.gateway.fetch(chargeId);
    if (lookup.kind === 'found') return this.apply(transaction, lookup);
    this.deps.logger.warn('The gateway did not return the charge', {
      transactionId: transaction.id,
      outcome: lookup.kind,
    });
    return 'none';
  }

  private async reviewWithoutCharge(transaction: Transaction, now: Date): Promise<Review> {
    const age = now.getTime() - transaction.createdAt.getTime();
    const lookup = await this.deps.gateway.findByReference(transaction.reference.value);
    if (lookup.kind === 'found') return this.apply(transaction, lookup);
    if (lookup.kind === 'absent') return age > UNCHARGED_CLOSE_AFTER_MS ? this.close(transaction) : 'none';
    this.deps.logger.warn('The gateway could not look the charge up', {
      transactionId: transaction.id,
      outcome: lookup.kind,
    });
    return 'alert';
  }

  // Adopta el cobro de la pasarela y, si ya tiene un estado final, lo aplica.
  private async apply(transaction: Transaction, lookup: Found): Promise<Review> {
    const { chargeId, card } = lookup;
    const reference = transaction.reference.value;
    if (lookup.status === 'PENDING') {
      await this.deps.settle.recordCharge({ reference, chargeId, card });
      return 'none';
    }
    const resolution = await this.deps.settle.resolve({ reference, chargeId, status: lookup.status, card });
    return resolution.ok && resolution.value.changed ? 'settled' : 'none';
  }

  private async close(transaction: Transaction): Promise<Review> {
    const resolution = await this.deps.settle.resolve({
      reference: transaction.reference.value,
      status: 'ERROR',
      closedBy: 'store',
      reason: 'The payment gateway has no charge for this reference.',
    });
    return resolution.ok && resolution.value.changed ? 'closed' : 'none';
  }
}
