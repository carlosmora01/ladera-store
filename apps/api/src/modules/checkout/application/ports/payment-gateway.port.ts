import type { CardSummary } from '../../domain/transaction.entity.js';

export type GatewayStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export interface ChargeRequest {
  readonly reference: string;
  readonly amountInCents: number;
  readonly customer: { readonly email: string; readonly fullName: string; readonly phone: string };
  readonly cardToken: string;
  readonly installments: number;
  readonly acceptanceToken: string;
  readonly personalAuthToken: string;
}

/** `rejected`: la pasarela no aceptó la petición; `unknown`: no hubo respuesta y pudo haber cobrado. */
export type ChargeOutcome =
  | {
      readonly kind: 'accepted';
      readonly chargeId: string;
      readonly status: GatewayStatus;
      readonly card?: CardSummary;
    }
  | { readonly kind: 'rejected'; readonly reason: string }
  | { readonly kind: 'unknown' };

export type ChargeLookup =
  | {
      readonly kind: 'found';
      readonly chargeId: string;
      readonly status: GatewayStatus;
      readonly card?: CardSummary;
    }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unknown' };

export interface PaymentGateway {
  charge(request: ChargeRequest): Promise<ChargeOutcome>;
  fetch(chargeId: string): Promise<ChargeLookup>;
  findByReference(reference: string): Promise<ChargeLookup>;
}
