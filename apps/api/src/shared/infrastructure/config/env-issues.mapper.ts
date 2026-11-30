import type { z } from 'zod';

export function variablesOf(error: z.ZodError): string[] {
  const names = error.issues.map((issue) => String(issue.path[0]));
  return [...new Set(names)];
}
