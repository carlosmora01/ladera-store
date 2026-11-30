// Qué paso es válido y qué efectos trae; `Transaction.settle` aplica el resultado.
//
//   PENDING ─ approved ─▶ APPROVED ─ voided ─▶ VOIDED
//      ├───── declined ─▶ DECLINED
//      ├───── error ────▶ ERROR
//      └───── voided ───▶ VOIDED
//
// La tienda solo cierra como ERROR y lo que la pasarela informe después reemplaza ese cierre.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidTransition, type InvalidTransition } from './checkout.errors.js';

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';
/** Quién cerró la transacción: la pasarela con un estado final, o la tienda sin él. */
export type ClosedBy = 'gateway' | 'store';

export interface SettleOutcome {
  readonly status: Exclude<TransactionStatus, 'PENDING'>;
  readonly closedBy: ClosedBy;
  readonly reason?: string;
}

/** Lo que el caso de uso debe hacer, en la misma escritura, para que el cambio quede completo. */
export interface SettlementEffects {
  readonly createDelivery: boolean;
  readonly reReserveStock: boolean;
  readonly releaseStock: boolean;
  readonly cancelDelivery: boolean;
}

export type SettlementDecision =
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'changed';
      readonly effects: SettlementEffects;
      /** Si la transacción tiene stock apartado después del cambio. */
      readonly stockReserved: boolean;
    };

/** Lo que la política necesita saber de la transacción actual. */
export interface SettlementSubject {
  readonly status: TransactionStatus;
  readonly closedBy: ClosedBy | null;
  readonly stockReserved: boolean;
}

const NO_EFFECTS: SettlementEffects = {
  createDelivery: false,
  reReserveStock: false,
  releaseStock: false,
  cancelDelivery: false,
};

function changed(
  current: SettlementSubject,
  effects: Partial<SettlementEffects>,
): Result<SettlementDecision, InvalidTransition> {
  const all = { ...NO_EFFECTS, ...effects };
  // Devolver el stock lo desmarca; volver a apartarlo lo marca.
  const stockReserved = all.reReserveStock || (current.stockReserved && !all.releaseStock);
  return ok({ kind: 'changed', effects: all, stockReserved });
}

export function decideSettlement(
  current: SettlementSubject,
  outcome: SettleOutcome,
): Result<SettlementDecision, InvalidTransition> {
  const closedByStore = current.closedBy === 'store';

  // Repetir el estado no cambia nada, salvo la pasarela sobre un cierre de la tienda.
  if (outcome.status === current.status && !(closedByStore && outcome.closedBy === 'gateway')) {
    return ok({ kind: 'unchanged' });
  }

  const invalid = err(invalidTransition(current.status, outcome.status));
  // La tienda solo cierra como ERROR.
  if (outcome.closedBy === 'store' && outcome.status !== 'ERROR') return invalid;

  if (current.status === 'PENDING') {
    return outcome.status === 'APPROVED'
      ? changed(current, { createDelivery: true })
      : changed(current, { releaseStock: current.stockReserved });
  }
  if (current.status === 'APPROVED') {
    return outcome.status === 'VOIDED'
      ? changed(current, { cancelDelivery: true, releaseStock: current.stockReserved })
      : invalid;
  }
  // Un estado final de la pasarela es definitivo.
  if (!closedByStore) return invalid;
  // Un APPROVED tardío vuelve a apartar el stock y crea la entrega.
  if (outcome.status === 'APPROVED') {
    return changed(current, { createDelivery: true, reReserveStock: true });
  }
  // Cualquier otro estado de la pasarela corrige el cierre sin efectos.
  return changed(current, {});
}
