export const GATEWAY_STATUSES = ['PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR'] as const;
export type GatewayStatus = (typeof GATEWAY_STATUSES)[number];
export type FinalGatewayStatus = Exclude<GatewayStatus, 'PENDING'>;

/** El estado de la pasarela en los términos del módulo, o `null` si no es uno de los cinco que documenta. */
export function toGatewayStatus(raw: string): GatewayStatus | null {
  return GATEWAY_STATUSES.find((status) => status === raw) ?? null;
}

export function isFinalStatus(status: GatewayStatus): status is FinalGatewayStatus {
  return status !== 'PENDING';
}
