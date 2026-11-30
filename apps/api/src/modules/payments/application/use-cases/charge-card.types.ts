import type { GatewayStatus } from '../../domain/charge-status.types.js';
import type { CardSummary } from '../../domain/charge.types.js';

export interface ChargeRequest {
  readonly reference: string;
  readonly amountInCents: number;
  readonly customer: { readonly email: string; readonly fullName: string; readonly phone: string };
  readonly cardToken: string;
  readonly installments: number;
  readonly acceptanceToken: string;
  readonly personalAuthToken: string;
}

/** `unknown`: no hubo respuesta, así que la pasarela pudo haber cobrado. */
export type ChargeOutcome =
  | {
      readonly kind: 'accepted';
      readonly chargeId: string;
      readonly status: GatewayStatus;
      readonly card?: CardSummary;
    }
  | { readonly kind: 'rejected'; readonly reason: string }
  | { readonly kind: 'unknown' };
