import { createHash, timingSafeEqual } from 'node:crypto';

import type { Hasher } from '../../application/ports/hasher.port.js';

export class NodeHasher implements Hasher {
  sha256Hex(input: string): string {
    return createHash('sha256').update(input, 'utf8').digest('hex');
  }

  safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    // `timingSafeEqual` exige la misma longitud en bytes; que la longitud difiera no es un secreto.
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
