// Días hábiles en hora de Colombia (UTC−5 fijo): lunes a viernes, sin festivos.
import { COLOMBIA_OFFSET_MS, DAY_MS } from './business-days.constants.js';

function isBusinessDay(instantMs: number): boolean {
  const weekday = new Date(instantMs + COLOMBIA_OFFSET_MS).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/** Suma días hábiles y conserva la hora del día. Un número de días inválido es un error de programación. */
export function addBusinessDays(from: Date, days: number): Date {
  if (!Number.isSafeInteger(days) || days < 0) {
    throw new RangeError(`Business days must be a non-negative safe integer, got ${String(days)}`);
  }
  let instantMs = from.getTime();
  let counted = 0;
  while (counted < days) {
    instantMs += DAY_MS;
    if (isBusinessDay(instantMs)) counted += 1;
  }
  return new Date(instantMs);
}
