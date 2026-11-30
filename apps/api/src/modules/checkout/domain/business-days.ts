// Días hábiles en hora de Colombia: lunes a viernes, sin festivos. Colombia está en UTC−5 todo el año
// (no hay horario de verano), así que alcanza con correr el reloj cinco horas para saber qué día es allá:
// un instante cerca de la medianoche UTC todavía pertenece al día anterior.

const COLOMBIA_OFFSET_MS = -5 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;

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
