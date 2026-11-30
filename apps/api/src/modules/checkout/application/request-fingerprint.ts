import type { Hasher } from '../../../shared/application/ports/hasher.port.js';

/** JSON con las claves de cada objeto ordenadas y sin las propiedades `undefined`. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonicalJson(inner)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 del JSON canónico del cuerpo. */
export function requestFingerprint(hasher: Hasher, body: unknown): string {
  return hasher.sha256Hex(canonicalJson(body));
}
