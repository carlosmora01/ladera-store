import type { GatewayStatus } from '../../domain/charge-status.types.js';
import type { CardSummary } from '../../domain/charge.types.js';

/** `absent`: la pasarela no conoce ese cobro. `unknown`: no se pudo saber. */
export type ChargeLookup =
  | {
      readonly kind: 'found';
      readonly chargeId: string;
      readonly status: GatewayStatus;
      readonly card?: CardSummary;
    }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unknown' };
