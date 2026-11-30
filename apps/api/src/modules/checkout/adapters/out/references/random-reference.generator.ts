import { randomInt } from 'node:crypto';

import type { ReferenceGenerator } from '../../../application/ports/reference-generator.port.js';
import {
  REFERENCE_ALPHABET,
  REFERENCE_PREFIX,
  REFERENCE_SUFFIX_LENGTH,
} from '../../../domain/reference.value-object.js';

/** Referencias al azar con el generador criptográfico de Node: no se pueden enumerar. */
export class RandomReferenceGenerator implements ReferenceGenerator {
  constructor(private readonly pick: (maximum: number) => number = (maximum) => randomInt(maximum)) {}

  next(): string {
    const symbols = Array.from(
      { length: REFERENCE_SUFFIX_LENGTH },
      () => REFERENCE_ALPHABET[this.pick(REFERENCE_ALPHABET.length)] ?? REFERENCE_ALPHABET[0],
    );
    return `${REFERENCE_PREFIX}${symbols.join('')}`;
  }
}
