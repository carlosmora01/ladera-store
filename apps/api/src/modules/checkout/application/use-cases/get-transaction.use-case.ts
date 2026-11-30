import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { PENDING_SYNC_INTERVAL_MS } from '../../domain/checkout.constants.js';
import { transactionNotFound, type TransactionNotFound } from '../../domain/checkout.errors.js';
import type { StoredTransaction } from '../ports/transaction-repository.port.js';
import { toPublicTransactionView } from '../views/transaction.view.js';
import type { PublicTransactionView } from '../views/transaction.view.types.js';
import type { GetTransactionDeps } from './get-transaction.types.js';

/** Lee una transacción; si sigue pendiente, consulta antes a la pasarela (a lo sumo una vez por intervalo). */
export class GetTransaction {
  constructor(private readonly deps: GetTransactionDeps) {}

  execute({
    transactionId,
  }: {
    transactionId: string;
  }): AsyncResult<PublicTransactionView, TransactionNotFound> {
    return AsyncResult.from(this.load(transactionId))
      .andThen((stored) => this.syncIfPending(stored))
      .map(toPublicTransactionView);
  }

  private async load(id: string): Promise<Result<StoredTransaction, TransactionNotFound>> {
    const stored = await this.deps.transactions.findById(id);
    return stored === null ? err(transactionNotFound()) : ok(stored);
  }

  private async syncIfPending(
    stored: StoredTransaction,
  ): Promise<Result<StoredTransaction, TransactionNotFound>> {
    const { transaction } = stored;
    const { chargeId } = transaction;
    if (transaction.status !== 'PENDING' || chargeId === null) return ok(stored);
    const granted = await this.deps.transactions.claimGatewayCheck(
      transaction.id,
      this.deps.clock.now(),
      PENDING_SYNC_INTERVAL_MS,
    );
    if (!granted) return ok(stored);

    const lookup = await this.deps.gateway.fetch(chargeId);
    if (lookup.kind !== 'found' || lookup.status === 'PENDING') return ok(stored);
    const resolution = await this.deps.settle.resolve({
      reference: transaction.reference.value,
      chargeId,
      status: lookup.status,
      card: lookup.card,
    });
    return resolution.ok ? ok(resolution.value.stored) : resolution;
  }
}
