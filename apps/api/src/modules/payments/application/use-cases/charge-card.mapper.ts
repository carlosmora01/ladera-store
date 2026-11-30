import type { GatewayCreateTransaction } from '../ports/gateway-api.port.js';
import { COLOMBIA_DIALING_CODE } from './charge-card.constants.js';
import type { ChargeRequest } from './charge-card.types.js';

export function toCreateTransaction(request: ChargeRequest, signature: string): GatewayCreateTransaction {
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
