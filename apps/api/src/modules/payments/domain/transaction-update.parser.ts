import { err, ok, type Result } from '../../../shared/domain/result.js';
import { cardOf } from './charge.value-object.js';
import { isRecord, isText } from './gateway-event.guards.js';
import type { Data, TransactionUpdate } from './gateway-event.types.js';
import { invalidEvent, type InvalidEvent } from './payments.errors.js';

export function transactionUpdateOf(data: Data): Result<TransactionUpdate, InvalidEvent> {
  const transaction = data.transaction;
  if (!isRecord(transaction)) return err(invalidEvent('data.transaction'));
  const { id, reference, status, payment_method: paymentMethod, status_message: statusMessage } = transaction;
  if (!isText(id) || !isText(reference) || typeof status !== 'string')
    return err(invalidEvent('data.transaction'));

  const extra = isRecord(paymentMethod) ? paymentMethod.extra : undefined;
  const found = isRecord(extra) ? cardOf(extra.brand, extra.last_four) : undefined;
  const card = found === undefined ? {} : { card: found };
  const message = isText(statusMessage) ? { statusMessage } : {};
  return ok({ chargeId: id, reference, status, ...card, ...message });
}
