import { err, ok, type Result } from '../../../shared/domain/result.js';
import { isRecord } from './gateway-event.guards.js';
import { invalidEvent, type InvalidEvent } from './payments.errors.js';

// Solo propiedades propias con un valor simple: un objeto o una propiedad heredada no se firman.
function valueAt(data: unknown, path: string): string | number | boolean | undefined {
  let current = data;
  for (const key of path.split('.')) {
    if (!isRecord(current) || !Object.hasOwn(current, key)) return undefined;
    current = current[key];
  }
  return typeof current === 'string' || typeof current === 'number' || typeof current === 'boolean'
    ? current
    : undefined;
}

/** Los valores de `data` en las rutas de `signature.properties`, en ese orden, y luego el `timestamp`. */
export function checksumPayload(event: {
  data: unknown;
  signature: { properties: readonly string[] };
  timestamp: number;
}): Result<string, InvalidEvent> {
  let payload = '';
  for (const path of event.signature.properties) {
    const value = valueAt(event.data, path);
    if (value === undefined) return err(invalidEvent('signature.properties'));
    payload += String(value);
  }
  return ok(payload + String(event.timestamp));
}
