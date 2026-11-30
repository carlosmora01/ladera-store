import type { CardSummary, PlaceOrderRequest, Quote } from '../domain/checkout';
import type { DeliveryForm } from '../domain/validation';
import type { CheckoutAttempt } from '../store/checkout.slice';

/** Los datos de entrega tal como salieron en la petición. */
export function deliveryFromRequest(request: PlaceOrderRequest): DeliveryForm {
  const { customer, shipping } = request;
  return {
    fullName: customer.fullName,
    email: customer.email,
    phone: customer.phone,
    address: shipping.address,
    addressDetail: shipping.addressDetail ?? '',
    city: shipping.city,
    region: shipping.region,
  };
}

/** La tarjeta del intento: lo que el resumen muestra de ella. */
export function cardFromAttempt(attempt: CheckoutAttempt, holder: string): CardSummary {
  const { payment } = attempt.request;
  return {
    token: payment.cardToken,
    brand: attempt.card.brand,
    last4: attempt.card.last4,
    holder,
    installments: payment.installments,
    expiresAt: 0,
  };
}

/** Con un intento sin respuesta, el total que se mostrará es el que se envió. */
export function quoteOfAttempt(quote: Quote, attempt: CheckoutAttempt): Quote {
  return { ...quote, totalInCents: attempt.request.expectedTotalInCents };
}
