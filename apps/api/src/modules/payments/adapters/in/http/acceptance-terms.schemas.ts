import { z } from 'zod';

const termSchema = z.strictObject({
  token: z.string().min(1),
  permalink: z.url({ protocol: /^https$/ }),
});

/** Las fichas y los enlaces de los dos términos que la persona acepta antes de pagar. */
export const acceptanceTermsSchema = z.strictObject({
  endUserPolicy: termSchema,
  personalDataAuth: termSchema,
});
