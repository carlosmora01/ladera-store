import type { Hasher } from '../../../../shared/application/ports/hasher.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import { integrityPayload, type CardSummary } from '../../domain/charge.value-object.js';
import type { GatewayStatus } from '../../domain/charge-status.mapping.js';
import type {
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../ports/gateway-api.port.js';
import type { GatewaySecrets } from '../ports/gateway-secrets.port.js';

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

// La pasarela pide el celular con el indicativo del país.
const COLOMBIA_DIALING_CODE = '57';

export class ChargeCard {
  constructor(
    private readonly gateway: GatewayApi,
    private readonly secrets: GatewaySecrets,
    private readonly hasher: Hasher,
    private readonly logger: Logger,
  ) {}

  async execute(request: ChargeRequest): Promise<ChargeOutcome> {
    const payload = integrityPayload({
      reference: request.reference,
      amountInCents: request.amountInCents,
      currency: 'COP',
    });
    const signature = this.hasher.sha256Hex(payload + (await this.secrets.integritySecret()));
    const call = await this.send(toCreateTransaction(request, signature));

    switch (call.kind) {
      case 'ok': {
        const { id, status, card } = call.value;
        return { kind: 'accepted', chargeId: id, status, ...(card === undefined ? {} : { card }) };
      }
      case 'rejected':
        return { kind: 'rejected', reason: call.reason };
      case 'unavailable':
        return { kind: 'unknown' };
    }
  }

  // Una respuesta que no se puede leer cuenta como sin respuesta; el aviso no lleva el cuerpo.
  private async send(body: GatewayCreateTransaction): Promise<GatewayCall<GatewayTransaction>> {
    try {
      return await this.gateway.createTransaction(body);
    } catch (error) {
      this.logger.warn('payment gateway gave an unusable answer to a charge', {
        reference: body.reference,
        error: error instanceof Error ? error.message : 'unknown',
      });
      return { kind: 'unavailable' };
    }
  }
}

function toCreateTransaction(request: ChargeRequest, signature: string): GatewayCreateTransaction {
  return {
    acceptance_token: request.acceptanceToken,
    accept_personal_auth: request.personalAuthToken,
    amount_in_cents: request.amountInCents,
    currency: 'COP',
    signature,
    customer_email: request.customer.email,
    reference: request.reference,
    payment_method: { type: 'CARD', token: request.cardToken, installments: request.installments },
    customer_data: {
      full_name: request.customer.fullName,
      phone_number: COLOMBIA_DIALING_CODE + request.customer.phone,
    },
  };
}
