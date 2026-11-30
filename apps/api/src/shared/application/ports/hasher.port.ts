// Puerto de hashes: firmas de integridad y comparaciones de secretos, sin que el núcleo importe `node:crypto`.

export interface Hasher {
  /** SHA-256 del texto (UTF-8) en hexadecimal minúscula. */
  sha256Hex(input: string): string;
  /** Compara dos textos en tiempo constante; con longitudes distintas responde `false`. */
  safeEqual(a: string, b: string): boolean;
}
