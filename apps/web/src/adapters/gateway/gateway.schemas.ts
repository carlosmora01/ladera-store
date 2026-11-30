import { z } from 'zod';

const contractSchema = z.object({
  acceptance_token: z.string().min(1),
  // Solo https.
  permalink: z.url({ protocol: /^https$/ }),
});

export const merchantInfoSchema = z.object({
  data: z.object({
    presigned_acceptance: contractSchema,
    presigned_personal_data_auth: contractSchema,
  }),
});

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
