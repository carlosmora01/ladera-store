import type { z } from 'zod';

export function parseResponse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  // El error lista las rutas que fallaron, sin sus valores.
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.map(String).join('.')))];
  throw new Error(`Unexpected response from the payment gateway (${fields.join(', ') || 'response'}).`);
}
