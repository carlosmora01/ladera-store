import type { Hasher } from '../../../../shared/application/ports/hasher.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import { integrityPayload } from '../../domain/charge-integrity.format.js';
import type {
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../ports/gateway-api.port.js';
import type { GatewaySecrets } from '../ports/gateway-secrets.port.js';
import { UNSIGNED_CHARGE_REASON } from './charge-card.constants.js';
import { toCreateTransaction } from './charge-card.mapper.js';
import type { ChargeOutcome, ChargeRequest } from './charge-card.types.js';

export class ChargeCard {
  constructor(
    private readonly gateway: GatewayApi,
    private readonly secrets: GatewaySecrets,
    private readonly hasher: Hasher,
    private readonly logger: Logger,
  ) {}

  async execute(request: ChargeRequest): Promise<ChargeOutcome> {
    const { reference } = request;
    const secret = await this.integritySecret(reference);
    // Sin la firma no se envía nada: la tienda puede cerrar la transacción y devolver el stock.
    if (secret === undefined) return { kind: 'rejected', reason: UNSIGNED_CHARGE_REASON };
    const payload = integrityPayload({ reference, amountInCents: request.amountInCents, currency: 'COP' });
    const call = await this.send(toCreateTransaction(request, this.hasher.sha256Hex(payload + secret)));

    switch (call.kind) {
      case 'ok': {
        const { id, status, card } = call.value;
        return { kind: 'accepted', chargeId: id, status, ...(card === undefined ? {} : { card }) };
      }
      case 'rejected': {
        // 401 y 403 son de configuración (llaves); los demás, de la petición.
        const level = call.status === 401 || call.status === 403 ? 'error' : 'warn';
        this.logger[level]('payment gateway rejected a charge', { reference, status: call.status });
        return { kind: 'rejected', reason: call.reason };
      }
      case 'unavailable':
        return { kind: 'unknown' };
    }
  }

  private async integritySecret(reference: string): Promise<string | undefined> {
    try {
      return await this.secrets.integritySecret();
    } catch (error) {
      this.logger.error('the integrity secret could not be read; the charge was not sent', {
        reference,
        error: error instanceof Error ? error.message : 'unknown',
      });
      return undefined;
    }
  }

  // Una respuesta que no se puede leer cuenta como sin respuesta; el aviso no lleva el cuerpo.
  private async send(body: GatewayCreateTransaction): Promise<GatewayCall<GatewayTransaction>> {
    try {
      return await this.gateway.createTransaction(body);
    } catch (error) {
      this.logger.warn('payment gateway gave an unusable answer to a charge', {
        reference: body.reference,
        error: error instanceof Error ? error.message : 'unknown',
      });
      return { kind: 'unavailable' };
    }
  }
}
