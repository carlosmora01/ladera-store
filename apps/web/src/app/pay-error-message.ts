import { formatCOP } from '../domain/money';
import type { PayError } from '../store/pay-order.thunk';

const CONNECTION_TEXT = 'No pudimos crear la transacción. Revisa la conexión e inténtalo de nuevo.';

/** El texto que ve la persona cuando pagar falla. */
export function payErrorMessage(error: PayError): string {
  switch (error.kind) {
    case 'out-of-stock':
      return error.adjustments;
    case 'amount-mismatch':
      return `El total cambió: ahora es ${formatCOP(error.quote.totalInCents)}. Revísalo y vuelve a pagar.`;
    case 'product-not-found':
      return 'Ajustamos tu pedido: uno de los cafés ya no está disponible.';
    case 'invalid-order':
      return 'Revisa tus datos de entrega e inténtalo de nuevo.';
    case 'card-expired':
      return 'La tarjeta venció. Escríbela de nuevo para seguir.';
    case 'incomplete':
      return 'Faltan datos para pagar. Revisa tu pedido e inténtalo de nuevo.';
    case 'key-reused':
      return 'Algo falló con este intento de pago. Inténtalo de nuevo.';
    case 'connection':
    case 'unexpected':
      return CONNECTION_TEXT;
  }
}
