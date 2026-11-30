import type { CardSummary } from '../../domain/charge.types.js';
import type { GatewayStatus } from '../../domain/charge-status.types.js';

/** El cuerpo para crear una transacción, con los nombres de la pasarela. No sale de este módulo. */
export interface GatewayCreateTransaction {
  readonly acceptance_token: string;
  readonly accept_personal_auth: string;
  readonly amount_in_cents: number;
  readonly currency: 'COP';
  readonly signature: string;
  readonly customer_email: string;
  readonly reference: string;
  readonly payment_method: { readonly type: 'CARD'; readonly token: string; readonly installments: number };
  readonly customer_data: { readonly full_name: string; readonly phone_number: string };
}

/** Una transacción de la pasarela, ya traducida y validada. */
export interface GatewayTransaction {
  readonly id: string;
  readonly reference: string;
  readonly status: GatewayStatus;
  readonly card?: CardSummary;
}

/** Un aviso que la persona acepta antes de pagar: su ficha de un solo uso y el enlace al texto. */
export interface AcceptanceTerm {
  readonly token: string;
  readonly permalink: string;
}

export interface AcceptanceTerms {
  readonly endUserPolicy: AcceptanceTerm;
  readonly personalDataAuth: AcceptanceTerm;
}

/** `rejected`: la pasarela respondió 4xx. `unavailable`: 5xx, error de red o tiempo límite. */
export type GatewayCall<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | { readonly kind: 'rejected'; readonly status: number; readonly reason: string }
  | { readonly kind: 'unavailable' };

export interface GatewayApi {
  /** Las fichas de aceptación son de un solo uso: cada llamada pide unas nuevas. */
  getMerchantTerms(): Promise<GatewayCall<AcceptanceTerms>>;
  createTransaction(body: GatewayCreateTransaction): Promise<GatewayCall<GatewayTransaction>>;
  getTransaction(id: string): Promise<GatewayCall<GatewayTransaction>>;
  findByReference(
    reference: string,
  ): Promise<GatewayCall<GatewayTransaction | null> | { readonly kind: 'unsupported' }>;
}
