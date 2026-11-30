import { err, ok, type Result } from '../../../shared/domain/result.js';
import { isRecord, isTextList } from './gateway-event.guards.js';
import type { GatewayEvent } from './gateway-event.types.js';
import { invalidEvent, type InvalidEvent } from './payments.errors.js';

export function parseGatewayEvent(body: unknown): Result<GatewayEvent, InvalidEvent> {
  if (!isRecord(body)) return err(invalidEvent('body'));
  const { event, data, environment, signature, timestamp } = body;
  if (typeof event !== 'string') return err(invalidEvent('event'));
  if (!isRecord(data)) return err(invalidEvent('data'));
  if (typeof environment !== 'string') return err(invalidEvent('environment'));
  if (!isRecord(signature) || !isTextList(signature.properties))
    return err(invalidEvent('signature.properties'));
  const { properties, checksum } = signature;
  if (checksum !== undefined && typeof checksum !== 'string') return err(invalidEvent('signature.checksum'));
  if (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp))
    return err(invalidEvent('timestamp'));
  return ok({
    event,
    data,
    environment,
    signature: checksum === undefined ? { properties } : { properties, checksum },
    timestamp,
  });
}
