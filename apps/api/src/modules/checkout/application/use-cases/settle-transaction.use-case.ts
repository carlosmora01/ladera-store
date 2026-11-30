import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { UnitOfWork, WriteConflict } from '../../../../shared/application/ports/unit-of-work.port.js';
import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { transactionNotFound, type TransactionNotFound } from '../../domain/checkout.errors.js';
import { Delivery } from '../../domain/delivery.entity.js';
import { Reference } from '../../domain/reference.value-object.js';
import type {
  CardSummary,
  ClosedBy,
  SettlementEffects,
  Transaction,
} from '../../domain/transaction.entity.js';
import type { Notifier } from '../ports/notifier.port.js';
import type { GatewayStatus } from '../ports/payment-gateway.port.js';
import { STOCK_TAG_PREFIX, type StockReservations } from '../ports/stock-reservations.port.js';
import {
  TRANSACTION_WRITE_TAGS,
  type StoredTransaction,
  type TransactionRepository,
} from '../ports/transaction-repository.port.js';
import { toOwnerTransactionView, type OwnerTransactionView } from '../views/transaction.view.js';

// Cuántas veces se vuelve a leer y a intentar si otra escritura cambió la transacción en medio.
const MAX_ATTEMPTS = 3;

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

interface Lookup {
  readonly reference?: string;
  readonly chargeId?: string;
}

interface Change {
  readonly transaction: Transaction;
  readonly effects: SettlementEffects;
}

/** Aplica el estado que dijo la pasarela (o la tienda) en una escritura atómica; repetirlo no cambia nada. */
export class SettleTransaction {
  constructor(private readonly deps: SettleTransactionDeps) {}

  /** Un estado de la pasarela, con su motivo si es DECLINED o ERROR; cerrar por la tienda va por `resolve`. */
  execute(input: Omit<SettleInput, 'closedBy'>): AsyncResult<OwnerTransactionView, TransactionNotFound> {
    const { reference, chargeId, status, card, reason } = input;
    const keepsReason = reason !== undefined && (status === 'DECLINED' || status === 'ERROR');
    return this.resolve({ reference, chargeId, status, card, ...(keepsReason ? { reason } : {}) }).map(
      ({ stored }) => toOwnerTransactionView(stored),
    );
  }

  /** Resuelve y entrega la transacción guardada y si hubo cambio; admite el cierre por la tienda. */
  resolve(input: SettleInput): AsyncResult<Resolution, TransactionNotFound> {
    return AsyncResult.from(this.settle(input, 1));
  }

  /** Anota el cobro que dio la pasarela sin cambiar el estado. */
  recordCharge(
    input: Lookup & { readonly chargeId: string; readonly card?: CardSummary },
  ): AsyncResult<StoredTransaction, TransactionNotFound> {
    return AsyncResult.from(this.record(input, 1));
  }

  private async settle(
    input: SettleInput,
    attempt: number,
  ): Promise<Result<Resolution, TransactionNotFound>> {
    const found = await this.find(input);
    if (found === null) return err(transactionNotFound());
    const now = this.deps.clock.now();

    const adopted = await this.adoptCharge(found, input, now);
    if (adopted === 'stale') return this.again(attempt, () => this.settle(input, attempt + 1));

    const decision = adopted.transaction.settle(
      {
        status: input.status,
        closedBy: input.closedBy ?? 'gateway',
        ...(input.reason === undefined ? {} : { reason: input.reason }),
      },
      now,
    );
    if (!decision.ok) {
      this.deps.logger.warn('Ignored a status the transaction cannot take', {
        transactionId: adopted.transaction.id,
        from: adopted.transaction.status,
        to: input.status,
      });
      return ok({ stored: adopted, changed: false });
    }
    if (decision.value.kind === 'unchanged') return ok({ stored: adopted, changed: false });

    const written = await this.write(adopted, decision.value, now, false);
    if (written === 'stale') return this.again(attempt, () => this.settle(input, attempt + 1));
    await this.notify(written.transaction);
    return ok({ stored: written, changed: true });
  }

  private async record(
    input: Lookup & { readonly chargeId: string; readonly card?: CardSummary },
    attempt: number,
  ): Promise<Result<StoredTransaction, TransactionNotFound>> {
    const found = await this.find(input);
    if (found === null) return err(transactionNotFound());
    const adopted = await this.adoptCharge(found, input, this.deps.clock.now());
    if (adopted === 'stale') return this.again(attempt, () => this.record(input, attempt + 1));
    return ok(adopted);
  }

  private async find(input: Lookup): Promise<StoredTransaction | null> {
    if (input.reference !== undefined) {
      const reference = Reference.parse(input.reference);
      if (reference.ok) {
        const byReference = await this.deps.transactions.findByReference(reference.value.value);
        if (byReference !== null) return byReference;
      }
    }
    return input.chargeId === undefined ? null : this.deps.transactions.findByChargeId(input.chargeId);
  }

  // Anota antes, en su propio lote, el cobro y la tarjeta que trae el aviso.
  private async adoptCharge(
    stored: StoredTransaction,
    charge: { readonly chargeId?: string; readonly card?: CardSummary },
    now: Date,
  ): Promise<StoredTransaction | 'stale'> {
    const { transaction } = stored;
    const chargeId = transaction.chargeId ?? charge.chargeId;
    const cardIsNew = charge.card !== undefined && transaction.card === null;
    if (chargeId === undefined || (transaction.chargeId !== null && !cardIsNew)) return stored;

    const charged = transaction.withCharge({ chargeId, card: charge.card }, now);
    const batch = this.deps.unitOfWork.begin();
    this.deps.transactions.stageChargeRecorded(batch, charged);
    const result = await batch.commit();
    return result.ok ? { transaction: charged, delivery: stored.delivery } : staleOrThrow(result.error);
  }

  // Si no alcanza el stock de un pago tardío, escribe otra vez sin apartarlo y deja la entrega en ON_HOLD.
  private async write(
    stored: StoredTransaction,
    change: Change,
    now: Date,
    stockOnHold: boolean,
  ): Promise<StoredTransaction | 'stale'> {
    const { effects } = change;
    const transaction = stockOnHold ? change.transaction.withStockOnHold(now) : change.transaction;
    const lines = stored.transaction.quote.lines.map(({ productId, quantity }) => ({ productId, quantity }));
    const delivery = this.deliveryFor(stored, transaction, effects, now, stockOnHold);

    const batch = this.deps.unitOfWork.begin();
    if (effects.reReserveStock && !stockOnHold) this.deps.stock.stageReserve(batch, lines);
    if (effects.releaseStock) this.deps.stock.stageRelease(batch, lines);
    this.deps.transactions.stageSettlement(batch, {
      transaction,
      expectedVersion: stored.transaction.version,
      ...(delivery === undefined ? {} : { delivery }),
    });
    const result = await batch.commit();
    if (result.ok) {
      if (stockOnHold) {
        this.deps.logger.error('Paid without stock', {
          transactionId: transaction.id,
          code: 'PAID_WITHOUT_STOCK',
        });
      }
      return { transaction, delivery: delivery ?? stored.delivery };
    }

    const onlyStock = result.error.conflicts.every(({ tag }) => tag.startsWith(STOCK_TAG_PREFIX));
    if (effects.reReserveStock && !stockOnHold && onlyStock) return this.write(stored, change, now, true);
    return staleOrThrow(result.error);
  }

  private deliveryFor(
    stored: StoredTransaction,
    transaction: Transaction,
    effects: SettlementEffects,
    now: Date,
    stockOnHold: boolean,
  ): Delivery | undefined {
    if (effects.createDelivery)
      return Delivery.schedule({
        id: this.deps.ids.next(),
        transactionId: transaction.id,
        address: transaction.shipping,
        approvedAt: now,
        status: stockOnHold ? 'ON_HOLD' : 'PREPARING',
      });
    return effects.cancelDelivery ? stored.delivery?.cancel(now) : undefined;
  }

  // El aviso es un extra: que falle no deshace una resolución ya guardada.
  private async notify(transaction: Transaction): Promise<void> {
    try {
      await this.deps.notifier.transactionSettled({
        transactionId: transaction.id,
        status: transaction.status,
      });
    } catch {
      this.deps.logger.error('The settlement notice failed', { transactionId: transaction.id });
    }
  }

  private again<T>(attempt: number, retry: () => Promise<T>): Promise<T> {
    if (attempt >= MAX_ATTEMPTS) throw new Error('The transaction kept changing while it was being settled.');
    return retry();
  }
}

/** `stale` si otra escritura cambió la transacción; cualquier otro conflicto no debería pasar. */
function staleOrThrow(conflict: WriteConflict): 'stale' {
  const tags = conflict.conflicts.map(({ tag }) => tag);
  if (tags.includes(TRANSACTION_WRITE_TAGS.version)) return 'stale';
  throw new Error(`Unexpected write conflict: ${tags.join(', ')}`);
}
