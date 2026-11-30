// La máquina de estados de una transacción: qué paso es válido y qué efectos trae. Es una función pura;
// `Transaction.settle` la usa y aplica el resultado.
//
//   PENDING ─ approved ─▶ APPROVED ─ voided ─▶ VOIDED
//      ├───── declined ─▶ DECLINED
//      ├───── error ────▶ ERROR
//      └───── voided ───▶ VOIDED
//
// Los estados finales que informa la pasarela (`closedBy: 'gateway'`) son definitivos. La tienda solo
// cierra como ERROR (`closedBy: 'store'`), y ese cierre se corrige si la pasarela informa un APPROVED.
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
  { readonly kind: 'unchanged' } | { readonly kind: 'changed'; readonly effects: SettlementEffects };

const NO_EFFECTS: SettlementEffects = {
  createDelivery: false,
  reReserveStock: false,
  releaseStock: false,
  cancelDelivery: false,
};

function changed(effects: Partial<SettlementEffects>): Result<SettlementDecision, InvalidTransition> {
  return ok({ kind: 'changed', effects: { ...NO_EFFECTS, ...effects } });
}

export function decideSettlement(
  current: { readonly status: TransactionStatus; readonly closedBy: ClosedBy | null },
  outcome: SettleOutcome,
): Result<SettlementDecision, InvalidTransition> {
  if (outcome.status === current.status) return ok({ kind: 'unchanged' });

  const invalid = err(invalidTransition(current.status, outcome.status));
  // La tienda no inventa estados de la pasarela: solo puede cerrar como ERROR.
  if (outcome.closedBy === 'store' && outcome.status !== 'ERROR') return invalid;

  if (current.status === 'PENDING') {
    return outcome.status === 'APPROVED'
      ? changed({ createDelivery: true })
      : changed({ releaseStock: true });
  }
  if (current.status === 'APPROVED') {
    return outcome.status === 'VOIDED' ? changed({ cancelDelivery: true, releaseStock: true }) : invalid;
  }
  // Un APPROVED de la pasarela gana sobre un cierre de la tienda: el stock se devolvió, hay que volver a apartarlo.
  if (current.closedBy === 'store' && outcome.status === 'APPROVED') {
    return changed({ createDelivery: true, reReserveStock: true });
  }
  return invalid;
}
