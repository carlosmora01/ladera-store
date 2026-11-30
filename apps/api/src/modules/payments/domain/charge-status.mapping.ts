import type { FinalGatewayStatus, GatewayStatus } from './charge-status.types.js';
import { GATEWAY_STATUSES } from './payments.constants.js';

/** El estado de la pasarela en los términos del módulo, o `null` si no es uno de los cinco que documenta. */
export function toGatewayStatus(raw: string): GatewayStatus | null {
  return GATEWAY_STATUSES.find((status) => status === raw) ?? null;
}

export function isFinalStatus(status: GatewayStatus): status is FinalGatewayStatus {
  return status !== 'PENDING';
}
