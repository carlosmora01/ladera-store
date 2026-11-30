import { z } from 'zod';

export const cardTokenSchema = z.object({
  data: z.object({
    id: z.string().min(1),
    brand: z.string().nullish(),
    last_four: z.string().regex(/^\d{4}$/),
    expires_at: z.iso.datetime({ offset: true }).nullish(),
    validity_ends_at: z.iso.datetime({ offset: true }).nullish(),
  }),
});

/** Una validación fallida: solo importan los nombres de los campos, nunca lo que dice la pasarela. */
export const rejectionSchema = z.object({
  error: z.object({ messages: z.record(z.string(), z.unknown()) }),
});
