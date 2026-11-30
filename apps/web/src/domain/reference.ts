export const REFERENCE_PATTERN = /^LAD-[0-9A-HJKMNP-TV-Z]{10}$/;

const PREFIX = 'LAD-';

/** Mayúsculas, sin espacios y, tras el prefijo, O -> 0 e I, L -> 1. */
export function normalizeReference(raw: string): string {
  const compact = raw.replace(/\s+/g, '').toUpperCase();
  if (!compact.startsWith(PREFIX)) return compact;
  return PREFIX + compact.slice(PREFIX.length).replace(/O/g, '0').replace(/[IL]/g, '1');
}

export const isReference = (value: string): boolean => REFERENCE_PATTERN.test(value);
