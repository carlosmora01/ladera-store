import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { GatewayApi } from '../ports/gateway-api.port.js';
import { foundCharge } from './fetch-charge.mapper.js';
import type { ChargeLookup } from './fetch-charge.types.js';

export class FindChargeByReference {
  constructor(
    private readonly gateway: GatewayApi,
    private readonly logger: Logger,
  ) {}

  async execute(reference: string): Promise<ChargeLookup> {
    const call = await this.gateway.findByReference(reference);
    switch (call.kind) {
      case 'ok':
        return call.value === null ? { kind: 'absent' } : foundCharge(call.value);
      case 'unsupported':
        return { kind: 'unsupported' };
      case 'rejected':
        this.logger.warn('payment gateway rejected a lookup by reference', { status: call.status });
        return { kind: 'unknown' };
      case 'unavailable':
        return { kind: 'unknown' };
    }
  }
}
