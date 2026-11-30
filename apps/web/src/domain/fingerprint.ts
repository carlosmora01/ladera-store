const compareKeys = (a: string, b: string): number => (a < b ? -1 : 1);

function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys);
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) => compareKeys(a, b));
    return Object.fromEntries(entries.map(([key, inner]) => [key, withSortedKeys(inner)]));
  }
  return value;
}

/** JSON con las claves ordenadas en todos los niveles. */
export const canonicalJson = (value: unknown): string => JSON.stringify(withSortedKeys(value));

/** Hash no criptográfico de 53 bits (cyrb53). */
function cyrb53(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export const fingerprintOf = (value: unknown): string =>
  cyrb53(canonicalJson(value)).toString(16).padStart(14, '0');
