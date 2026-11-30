import type { GATEWAY_STATUSES } from './payments.constants.js';

export type GatewayStatus = (typeof GATEWAY_STATUSES)[number];
export type FinalGatewayStatus = Exclude<GatewayStatus, 'PENDING'>;
