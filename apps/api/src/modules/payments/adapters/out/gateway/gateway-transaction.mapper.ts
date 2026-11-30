import type { z } from 'zod';

import type { GatewayTransaction } from '../../../application/ports/gateway-api.port.js';
import { cardOf } from '../../../domain/charge.value-object.js';
import { parseResponse } from './gateway-response.parser.js';
import { listSchema, singleSchema, transactionSchema } from './gateway-transaction.schemas.js';

type RawTransaction = z.output<typeof transactionSchema>;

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
  return translate(parseResponse(transactionSchema, raw));
}

/** El cuerpo de una respuesta con una transacción (`{ data: {...} }`). */
export function fromTransactionResponse(body: unknown): GatewayTransaction {
  return translate(parseResponse(singleSchema, body).data);
}

/** El cuerpo de una respuesta con una lista de transacciones (`{ data: [...] }`). */
export function fromTransactionListResponse(body: unknown): GatewayTransaction[] {
  return parseResponse(listSchema, body).data.map(translate);
}
