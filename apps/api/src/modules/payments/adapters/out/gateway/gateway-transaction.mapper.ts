import { z } from 'zod';

import type { GatewayTransaction } from '../../../application/ports/gateway-api.port.js';
import { GATEWAY_STATUSES } from '../../../domain/charge-status.mapping.js';

const transactionSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  status: z.enum(GATEWAY_STATUSES),
  payment_method: z
    .object({ extra: z.object({ brand: z.string().optional(), last_four: z.string().optional() }).nullish() })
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
const messagesSchema = z.record(z.string(), z.array(z.string()));

const MAX_REASON_LENGTH = 300;

type RawTransaction = z.output<typeof transactionSchema>;

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  // Solo las rutas que fallaron, nunca los valores: la respuesta trae datos del cliente.
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.map(String).join('.')))];
  throw new Error(`Unexpected response from the payment gateway (${fields.join(', ') || 'response'}).`);
}

function translate({
  id,
  reference,
  status,
  payment_method: paymentMethod,
}: RawTransaction): GatewayTransaction {
  const brand = paymentMethod?.extra?.brand;
  const last4 = paymentMethod?.extra?.last_four;
  return { id, reference, status, ...(brand && last4 ? { card: { brand, last4 } } : {}) };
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
  const messages = messagesSchema.safeParse(error.messages);
  if (!messages.success) return error.type;
  const details = Object.entries(messages.data)
    .map(([field, list]) => `${field}: ${list.join(', ')}`)
    .join('; ');
  return error.type ? `${error.type}: ${details}` : details;
}
