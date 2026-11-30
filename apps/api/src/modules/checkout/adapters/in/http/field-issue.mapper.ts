import type { DomainError } from '../../../../../shared/domain/domain-error.js';

/** Un problema de la regla del dominio, con la ruta del campo que nombra. */
export function fieldIssue(error: DomainError) {
  const field = error.details?.field;
  return { code: 'custom' as const, path: typeof field === 'string' ? [field] : [], message: error.message };
}
