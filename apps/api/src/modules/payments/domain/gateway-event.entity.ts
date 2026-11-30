import { err, ok, type Result } from '../../../shared/domain/result.js';
import type { CardSummary } from './charge.value-object.js';
import { invalidEvent, type InvalidEvent } from './payments.errors.js';

type Data = Readonly<Record<string, unknown>>;

/** Un aviso de la pasarela, con la forma ya comprobada. `data` sigue siendo de la pasarela. */
export interface GatewayEvent {
  readonly event: string;
  readonly data: Data;
  readonly environment: string;
  readonly signature: { readonly properties: readonly string[]; readonly checksum?: string };
  readonly timestamp: number;
}

/** Lo que importa de un `transaction.updated`. `status` todavía es el texto de la pasarela. */
export interface TransactionUpdate {
  readonly chargeId: string;
  readonly reference: string;
  readonly status: string;
  readonly card?: CardSummary;
  /** El motivo que da la pasarela (`status_message`), si lo da. */
  readonly statusMessage?: string;
}

const isRecord = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isTextList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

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

/** Las rutas que un `transaction.updated` tiene que incluir entre sus propiedades firmadas. */
export const REQUIRED_SIGNED_PROPERTIES = ['transaction.id', 'transaction.status'] as const;

/** Si el aviso firma la referencia de la transacción, además del id del cobro. */
export function signsReference(event: GatewayEvent): boolean {
  return event.signature.properties.includes('transaction.reference');
}

export function signsTransactionUpdate(event: GatewayEvent): boolean {
  return REQUIRED_SIGNED_PROPERTIES.every((path) => event.signature.properties.includes(path));
}

export function transactionUpdateOf(data: Data): Result<TransactionUpdate, InvalidEvent> {
  const transaction = data.transaction;
  if (!isRecord(transaction)) return err(invalidEvent('data.transaction'));
  const { id, reference, status, payment_method: paymentMethod, status_message: statusMessage } = transaction;
  if (!isText(id) || !isText(reference) || typeof status !== 'string')
    return err(invalidEvent('data.transaction'));

  const extra = isRecord(paymentMethod) ? paymentMethod.extra : undefined;
  const brand = isRecord(extra) ? extra.brand : undefined;
  const last4 = isRecord(extra) ? extra.last_four : undefined;
  const card = isText(brand) && isText(last4) ? { card: { brand, last4 } } : {};
  const message = isText(statusMessage) ? { statusMessage } : {};
  return ok({ chargeId: id, reference, status, ...card, ...message });
}
