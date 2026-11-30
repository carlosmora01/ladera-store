import { z } from 'zod';

import type { GatewayTransaction } from '../../../application/ports/gateway-api.port.js';
import { GATEWAY_STATUSES } from '../../../domain/charge-status.mapping.js';
import { cardOf } from '../../../domain/charge.value-object.js';

const transactionSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  status: z.enum(GATEWAY_STATUSES),
  payment_method: z
    .object({ extra: z.object({ brand: z.string().nullish(), last_four: z.string().nullish() }).nullish() })
    .nullish(),
});

const singleSchema = z.object({ data: transactionSchema });
const listSchema = z.object({ data: z.array(transactionSchema) });

const errorSchema = z.object({
  error: z.object({
    type: z.string().optional(),
    reason: z.string().optional(),
    messages: z.unknown().optional(),
  }),
});

const MAX_REASON_LENGTH = 300;

type RawTransaction = z.output<typeof transactionSchema>;

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  // El error lista las rutas que fallaron, sin sus valores.
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.map(String).join('.')))];
  throw new Error(`Unexpected response from the payment gateway (${fields.join(', ') || 'response'}).`);
}

function translate({
  id,
  reference,
  status,
  payment_method: paymentMethod,
}: RawTransaction): GatewayTransaction {
  const card = cardOf(paymentMethod?.extra?.brand, paymentMethod?.extra?.last_four);
  return { id, reference, status, ...(card === undefined ? {} : { card }) };
}

export function toGatewayTransaction(raw: unknown): GatewayTransaction {
  return translate(parse(transactionSchema, raw));
}

/** El cuerpo de una respuesta con una transacción (`{ data: {...} }`). */
export function fromTransactionResponse(body: unknown): GatewayTransaction {
  return translate(parse(singleSchema, body).data);
}

/** El cuerpo de una respuesta con una lista de transacciones (`{ data: [...] }`). */
export function fromTransactionListResponse(body: unknown): GatewayTransaction[] {
  return parse(listSchema, body).data.map(translate);
}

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
