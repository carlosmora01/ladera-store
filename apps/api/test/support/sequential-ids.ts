import type { IdGenerator } from '../../src/shared/application/ports/id-generator.port.js';

/** Ids de pruebas: `tx-1`, `tx-2`... */
export class SequentialIdGenerator implements IdGenerator {
  private count = 0;

  constructor(private readonly prefix = 'id') {}

  next(): string {
    this.count += 1;
    return `${this.prefix}-${String(this.count)}`;
  }
}
