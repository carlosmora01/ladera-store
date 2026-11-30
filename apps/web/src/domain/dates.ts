const COLOMBIA_OFFSET_MS = -5 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;

/** Corre el instante a UTC−5: sus campos UTC son la hora de Colombia. */
const colombiaWallClock = (instantMs: number): Date => new Date(instantMs + COLOMBIA_OFFSET_MS);

const isBusinessDay = (instantMs: number): boolean => {
  const weekday = colombiaWallClock(instantMs).getUTCDay();
  return weekday !== 0 && weekday !== 6;
};

/** Suma días hábiles (lunes a viernes, sin festivos) y conserva la hora del día. */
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

// El instante ya está corrido a UTC−5: Intl escribe sus campos UTC.
const dayMonth = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayOnly = new Intl.DateTimeFormat('es-CO', { day: 'numeric', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('es-CO', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'UTC',
});

/** "entre el 2 y el 4 de diciembre" o "entre el 30 de noviembre y el 2 de diciembre" */
export function formatDeliveryWindow(fromIso: string, toIso: string): string {
  const from = colombiaWallClock(Date.parse(fromIso));
  const to = colombiaWallClock(Date.parse(toIso));
  const sameMonth = from.getUTCMonth() === to.getUTCMonth() && from.getUTCFullYear() === to.getUTCFullYear();
  return sameMonth
    ? `entre el ${dayOnly.format(from)} y el ${dayMonth.format(to)}`
    : `entre el ${dayMonth.format(from)} y el ${dayMonth.format(to)}`;
}

/** "28 de noviembre, 11:42 a. m." La fecha y la hora se juntan aquí: el conector de `Intl` cambia según el ICU. */
export function formatDateTime(iso: string): string {
  const wallClock = colombiaWallClock(Date.parse(iso));
  return `${dayMonth.format(wallClock)}, ${time.format(wallClock)}`.replace(/\u202f/g, ' ');
}
