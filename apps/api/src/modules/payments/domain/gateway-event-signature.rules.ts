import { REQUIRED_SIGNED_PROPERTIES } from './gateway-event.constants.js';
import type { GatewayEvent } from './gateway-event.types.js';

/** Si el aviso firma la referencia de la transacción, además del id del cobro. */
export function signsReference(event: GatewayEvent): boolean {
  return event.signature.properties.includes('transaction.reference');
}

export function signsTransactionUpdate(event: GatewayEvent): boolean {
  return REQUIRED_SIGNED_PROPERTIES.every((path) => event.signature.properties.includes(path));
}
