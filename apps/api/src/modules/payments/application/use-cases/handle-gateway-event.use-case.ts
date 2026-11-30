import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { isFinalStatus, toGatewayStatus } from '../../domain/charge-status.mapping.js';
import { checksumPayload } from '../../domain/gateway-event-checksum.format.js';
import { signsReference, signsTransactionUpdate } from '../../domain/gateway-event-signature.rules.js';
import { parseGatewayEvent } from '../../domain/gateway-event.entity.js';
import type { GatewayEvent } from '../../domain/gateway-event.types.js';
import { MAX_REASON_LENGTH } from '../../domain/payments.constants.js';
import { invalidSignature, type InvalidEvent, type InvalidSignature } from '../../domain/payments.errors.js';
import { transactionUpdateOf } from '../../domain/transaction-update.parser.js';
import { TRANSACTION_UPDATED } from './handle-gateway-event.constants.js';
import type { Handled, HandleGatewayEventDeps } from './handle-gateway-event.types.js';

/** Verifica un aviso de la pasarela y, si trae un estado final de una transacción, lo pasa a resolver. */
export class HandleGatewayEvent {
  constructor(private readonly deps: HandleGatewayEventDeps) {}

  execute(input: {
    body: unknown;
    headerChecksum?: string;
  }): AsyncResult<Handled, InvalidSignature | InvalidEvent> {
    return AsyncResult.from(parseGatewayEvent(input.body))
      .andThen((event) => this.verify(event, input.headerChecksum))
      .andThen((event) => this.settle(event));
  }

  private async verify(
    event: GatewayEvent,
    headerChecksum: string | undefined,
  ): Promise<Result<GatewayEvent, InvalidSignature | InvalidEvent>> {
    const payload = checksumPayload(event);
    if (!payload.ok) return payload;
    const expected = this.deps.hasher.sha256Hex(payload.value + (await this.deps.secrets.eventsSecret()));
    // La pasarela manda el checksum en mayúsculas; vale el del cuerpo o el de la cabecera.
    const valid = [event.signature.checksum, headerChecksum].some(
      (checksum) => checksum !== undefined && this.deps.hasher.safeEqual(checksum.toLowerCase(), expected),
    );
    if (valid) return ok(event);
    this.deps.logger.warn('gateway event with an invalid signature');
    return err(invalidSignature());
  }

  private async settle(event: GatewayEvent): Promise<Result<Handled, InvalidSignature | InvalidEvent>> {
    if (event.environment !== this.deps.environment) {
      this.deps.logger.warn('gateway event from another environment ignored', {
        environment: event.environment,
      });
      return ok({ handled: false });
    }
    if (event.event !== TRANSACTION_UPDATED) return ok({ handled: false });
    if (!signsTransactionUpdate(event)) {
      this.deps.logger.warn('gateway event that does not sign the transaction id and status');
      return err(invalidSignature());
    }

    const update = transactionUpdateOf(event.data);
    if (!update.ok) return update;
    const { chargeId, reference, card, statusMessage } = update.value;
    const status = toGatewayStatus(update.value.status);
    if (status === null) {
      this.deps.logger.warn('gateway event with an unknown status', { chargeId });
      return ok({ handled: false });
    }
    if (!isFinalStatus(status)) return ok({ handled: false });

    // Solo lo firmado decide qué transacción se resuelve: la referencia, si no va firmada, queda fuera.
    const { found } = await this.deps.results.settle({
      ...(signsReference(event) ? { reference } : {}),
      chargeId,
      status,
      ...(card === undefined ? {} : { card }),
      ...(statusMessage !== undefined && (status === 'DECLINED' || status === 'ERROR')
        ? { reason: statusMessage.slice(0, MAX_REASON_LENGTH) }
        : {}),
    });
    if (!found) this.deps.logger.warn('gateway event for an unknown transaction', { reference, chargeId });
    return ok({ handled: found });
  }
}
