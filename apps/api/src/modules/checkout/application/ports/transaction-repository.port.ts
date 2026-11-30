import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';
import type { Delivery } from '../../domain/delivery.entity.js';
import type { Transaction } from '../../domain/transaction.entity.js';

/** Las etiquetas con que un lote que choca dice qué condición falló. */
export const TRANSACTION_WRITE_TAGS = {
  transaction: 'transaction',
  reference: 'reference',
  idempotency: 'idempotency',
  version: 'transaction-version',
} as const;

export interface StoredTransaction {
  readonly transaction: Transaction;
  readonly delivery: Delivery | null;
}

/** Dónde sigue una lista de pendientes: después de esta transacción. */
export interface PendingCursor {
  readonly id: string;
  readonly createdAt: Date;
}

export interface Placement {
  readonly transaction: Transaction;
  readonly idempotency: { readonly key: string; readonly requestHash: string; readonly expiresAt: Date };
}

export interface TransactionRepository {
  /** Etiquetas de conflicto: `transaction`, `reference` e `idempotency`. */
  stagePlacement(batch: WriteBatch, placement: Placement): void;
  /**
   * Guarda el cobro de la transacción (ya con su `chargeId`) si la guardada está en `transaction.version - 1`.
   * Etiqueta de conflicto: `transaction-version`.
   */
  stageChargeRecorded(batch: WriteBatch, transaction: Transaction): void;
  /**
   * Guarda la resolución si la guardada sigue en `expectedVersion`; `transaction.version` tiene que ser mayor.
   * Etiqueta de conflicto: `transaction-version`. No cabe en el mismo lote que `stageChargeRecorded`: tocan
   * el mismo ítem.
   */
  stageSettlement(
    batch: WriteBatch,
    input: { transaction: Transaction; expectedVersion: number; delivery?: Delivery },
  ): void;
  /** Lectura fuerte, con la entrega si ya existe. */
  findById(id: string): Promise<StoredTransaction | null>;
  findByReference(reference: string): Promise<StoredTransaction | null>;
  findByChargeId(chargeId: string): Promise<StoredTransaction | null>;
  /** `null` si la clave no existe o ya venció. */
  findIdempotency(key: string, now: Date): Promise<{ requestHash: string; transactionId: string } | null>;
  /** Concede la consulta a la pasarela si pasó `minIntervalMs` desde la última concedida. */
  claimGatewayCheck(id: string, now: Date, minIntervalMs: number): Promise<boolean>;
  /** Las pendientes creadas antes de `createdBefore`, de la más vieja a la más nueva, a partir de la que sigue a `after`. */
  listPending(createdBefore: Date, limit: number, after?: PendingCursor): Promise<Transaction[]>;
}
