import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { gatewayUnavailable } from '../../domain/payments.errors.js';
import type { AcceptanceTerms, GatewayApi, GatewayCall } from '../ports/gateway-api.port.js';
import type { GetAcceptanceTermsError } from './get-acceptance-terms.types.js';

/** Pide a la pasarela las fichas de aceptación; cada llamada trae unas nuevas porque son de un solo uso. */
export class GetAcceptanceTerms {
  constructor(
    private readonly gateway: GatewayApi,
    private readonly logger: Logger,
  ) {}

  execute(): AsyncResult<AcceptanceTerms, GetAcceptanceTermsError> {
    return AsyncResult.from(this.fetch());
  }

  private async fetch(): Promise<Result<AcceptanceTerms, GetAcceptanceTermsError>> {
    const call = await this.lookUp();
    if (call.kind === 'ok') return ok(call.value);
    this.logger.warn('payment gateway did not give the acceptance terms', {
      outcome: call.kind,
      ...(call.kind === 'rejected' ? { status: call.status } : {}),
    });
    return err(gatewayUnavailable());
  }

  // Una respuesta que no se puede leer cuenta como sin respuesta; el aviso no lleva el cuerpo.
  private async lookUp(): Promise<GatewayCall<AcceptanceTerms>> {
    try {
      return await this.gateway.getMerchantTerms();
    } catch (error) {
      this.logger.warn('payment gateway gave an unusable answer to the acceptance terms request', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      return { kind: 'unavailable' };
    }
  }
}
