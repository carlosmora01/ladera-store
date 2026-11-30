import { z } from 'zod';

const acceptanceSchema = z.object({
  acceptance_token: z.string().min(1),
  permalink: z.url({ protocol: /^https$/ }),
});

export const merchantSchema = z.object({
  data: z.object({
    presigned_acceptance: acceptanceSchema,
    presigned_personal_data_auth: acceptanceSchema,
  }),
});
