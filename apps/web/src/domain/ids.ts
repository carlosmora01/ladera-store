const UUID_BYTES = 16;

const randomBytesFromCrypto = (length: number): Uint8Array => crypto.getRandomValues(new Uint8Array(length));

const hex = (byte: number): string => byte.toString(16).padStart(2, '0');

/** UUID v4 con `crypto.getRandomValues`. */
export function newIdempotencyKey(
  randomBytes: (length: number) => Uint8Array = randomBytesFromCrypto,
): string {
  const bytes = randomBytes(UUID_BYTES);
  if (bytes.length !== UUID_BYTES) {
    throw new RangeError(`Expected ${UUID_BYTES} random bytes, got ${bytes.length}`);
  }
  const digits = Array.from(bytes, (byte, index) => {
    if (index === 6) return hex((byte & 0x0f) | 0x40); // versión 4
    if (index === 8) return hex((byte & 0x3f) | 0x80); // variante RFC 4122
    return hex(byte);
  }).join('');
  return [
    digits.slice(0, 8),
    digits.slice(8, 12),
    digits.slice(12, 16),
    digits.slice(16, 20),
    digits.slice(20),
  ].join('-');
}
