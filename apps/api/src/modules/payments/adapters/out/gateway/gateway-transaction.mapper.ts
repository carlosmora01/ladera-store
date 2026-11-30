import type { z } from 'zod';

import type { GatewayTransaction } from '../../../application/ports/gateway-api.port.js';
import { cardOf } from '../../../domain/charge.value-object.js';
import { listSchema, singleSchema, transactionSchema } from './gateway-transaction.schemas.js';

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
