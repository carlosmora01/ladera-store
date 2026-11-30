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
import { NO_EFFECTS } from './transaction-settlement.constants.js';
import type {
  SettleOutcome,
  SettlementDecision,
  SettlementEffects,
  SettlementSubject,
} from './transaction-settlement.types.js';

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
