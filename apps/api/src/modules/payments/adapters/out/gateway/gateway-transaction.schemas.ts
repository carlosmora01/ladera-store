import { z } from 'zod';

import { GATEWAY_STATUSES } from '../../../domain/payments.constants.js';

export const transactionSchema = z.object({
  id: z.string().min(1),
  reference: z.string().min(1),
  status: z.enum(GATEWAY_STATUSES),
  payment_method: z
    .object({ extra: z.object({ brand: z.string().nullish(), last_four: z.string().nullish() }).nullish() })
    .nullish(),
});

export const singleSchema = z.object({ data: transactionSchema });
export const listSchema = z.object({ data: z.array(transactionSchema) });

export const errorSchema = z.object({
  error: z.object({
    type: z.string().optional(),
    reason: z.string().optional(),
    messages: z.unknown().optional(),
  }),
});
