import type { GatewayTransaction } from '../ports/gateway-api.port.js';
import type { ChargeLookup } from './fetch-charge.types.js';

export function foundCharge(transaction: GatewayTransaction): ChargeLookup {
  const { id, status, card } = transaction;
  return { kind: 'found', chargeId: id, status, ...(card === undefined ? {} : { card }) };
}
