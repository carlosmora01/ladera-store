import type { Result } from '../shared/domain/result.js';

export function unlessBroken(result: Result<void, { readonly code: string }>): void {
  if (!result.ok) throw new Error(`Stock lines that checkout built were refused: ${result.error.code}.`);
}
