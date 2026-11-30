import { CIRCULAR, REDACTED, SENSITIVE_SUFFIXES } from './log-context.constants.js';

function isSensitive(key: string): boolean {
  const normalized = key.toLowerCase().replaceAll(/[_-]/g, '');
  return SENSITIVE_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

/** Copia del valor lista para `JSON.stringify`: oculta campos sensibles, y no se rompe con ciclos ni `bigint`. */
export function sanitize(value: unknown, ancestors: readonly object[]): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (typeof value !== 'object' || value === null) return value;
  // Solo cuenta como ciclo un objeto que se contiene a sí mismo; el mismo objeto en dos ramas es válido.
  if (ancestors.includes(value)) return CIRCULAR;
  if (value instanceof Date) return value;

  const path = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item: unknown) => sanitize(item, path));
  // `fromEntries` define propiedades propias: una clave `__proto__` no toca el prototipo.
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, isSensitive(key) ? REDACTED : sanitize(item, path)]),
  );
}
