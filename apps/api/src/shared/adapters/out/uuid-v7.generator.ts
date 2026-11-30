import { v7 } from 'uuid';

import type { IdGenerator } from '../../application/ports/id-generator.port.js';

/** UUID v7: lleva la hora al inicio, así que los ids creados en orden también ordenan como texto. */
export class UuidV7Generator implements IdGenerator {
  next(): string {
    return v7();
  }
}
