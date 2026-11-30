import { LAST4_PATTERN } from './charge.constants.js';
import type { CardSummary } from './charge.types.js';

/** La tarjeta, solo si la pasarela da una marca y cuatro dígitos; si no, ninguna. */
export function cardOf(brand: unknown, last4: unknown): CardSummary | undefined {
  return typeof brand === 'string' && brand !== '' && typeof last4 === 'string' && LAST4_PATTERN.test(last4)
    ? { brand, last4 }
    : undefined;
}
