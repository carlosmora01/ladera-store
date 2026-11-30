import type { CardSummary } from '../../domain/charge.value-object.js';
import type { FinalGatewayStatus } from '../../domain/charge-status.mapping.js';

export interface SettleInput {
  readonly reference?: string;
  readonly chargeId?: string;
  readonly status: FinalGatewayStatus;
  readonly card?: CardSummary;
  /** El motivo de un DECLINED o un ERROR, según la pasarela. */
  readonly reason?: string;
}

/** A dónde van los estados finales que avisa la pasarela. `found: false` si la transacción no existe. */
export interface PaymentResults {
  settle(input: SettleInput): Promise<{ found: boolean }>;
}
