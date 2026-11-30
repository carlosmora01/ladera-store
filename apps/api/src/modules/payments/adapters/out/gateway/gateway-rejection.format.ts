import type { z } from 'zod';

import { MAX_REASON_LENGTH } from '../../../domain/payments.constants.js';
import { errorSchema } from './gateway-transaction.schemas.js';

/** El motivo de un 4xx según lo que explique la pasarela; si no explica nada, el estado HTTP. */
export function rejectionReason(status: number, body: unknown): string {
  const parsed = errorSchema.safeParse(body);
  const explained = parsed.success ? describe(parsed.data.error) : undefined;
  return (explained ?? `HTTP ${String(status)}`).slice(0, MAX_REASON_LENGTH);
}

function describe(error: z.output<typeof errorSchema>['error']): string | undefined {
  if (error.reason) return error.reason;
  const details = flattenMessages('', error.messages).join('; ');
  if (details === '') return error.type;
  return error.type ? `${error.type}: ${details}` : details;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// `{ campo: [textos] }`, anidado con o sin `messages` en medio, queda como `ruta.del.campo: textos`.
function flattenMessages(path: string, value: unknown): string[] {
  if (Array.isArray(value)) {
    const texts = value.filter((item): item is string => typeof item === 'string');
    return path !== '' && texts.length > 0 ? [`${path}: ${texts.join(', ')}`] : [];
  }
  if (!isRecord(value)) return [];
  const inner = isRecord(value.messages) ? value.messages : value;
  return Object.entries(inner).flatMap(([key, nested]) =>
    flattenMessages(path === '' ? key : `${path}.${key}`, nested),
  );
}
