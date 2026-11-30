import type { PaymentGateway } from '../modules/checkout/application/ports/payment-gateway.port.js';
import type { SettleTransaction } from '../modules/checkout/application/use-cases/settle-transaction.use-case.js';
import type { PaymentResults } from '../modules/payments/application/ports/payment-results.port.js';
import type { PaymentsUseCases } from '../modules/payments/payments.wiring.types.js';

/** El puerto `PaymentGateway` de checkout sobre los casos de uso de payments. */
export function paymentGatewayOver(
  payments: Pick<PaymentsUseCases, 'chargeCard' | 'fetchCharge' | 'findChargeByReference'>,
): PaymentGateway {
  return {
    charge: (request) => payments.chargeCard.execute(request),
    fetch: (chargeId) => payments.fetchCharge.execute(chargeId),
    findByReference: (reference) => payments.findChargeByReference.execute(reference),
  };
}

/** Los avisos de payments van a `SettleTransaction`; una transacción que no existe es `found: false`. */
export function paymentResultsOver(settle: () => SettleTransaction): PaymentResults {
  return {
    async settle(input) {
      // El único error de resolver es TRANSACTION_NOT_FOUND.
      const result = await settle().execute(input);
      return { found: result.ok };
    },
  };
}
