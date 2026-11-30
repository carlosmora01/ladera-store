import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { CardSummary } from '../../domain/charge.value-object.js';
import type { GatewayStatus } from '../../domain/charge-status.mapping.js';
import type { GatewayApi, GatewayCall, GatewayTransaction } from '../ports/gateway-api.port.js';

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

export function foundCharge(transaction: GatewayTransaction): ChargeLookup {
  const { id, status, card } = transaction;
  return { kind: 'found', chargeId: id, status, ...(card === undefined ? {} : { card }) };
}

export class FetchCharge {
  constructor(
    private readonly gateway: GatewayApi,
    private readonly logger: Logger,
  ) {}

  async execute(chargeId: string): Promise<ChargeLookup> {
    const call = await this.lookUp(chargeId);
    if (call.kind === 'ok') return foundCharge(call.value);
    if (call.kind === 'rejected') {
      if (call.status === 404) return { kind: 'absent' };
      this.logger.warn('payment gateway rejected a lookup', { status: call.status });
    }
    return { kind: 'unknown' };
  }

  // Una respuesta que no se puede leer cuenta como sin respuesta; el aviso no lleva el cuerpo.
  private async lookUp(chargeId: string): Promise<GatewayCall<GatewayTransaction>> {
    try {
      return await this.gateway.getTransaction(chargeId);
    } catch (error) {
      this.logger.warn('payment gateway gave an unusable answer to a lookup', {
        chargeId,
        error: error instanceof Error ? error.message : 'unknown',
      });
      return { kind: 'unavailable' };
    }
  }
}
