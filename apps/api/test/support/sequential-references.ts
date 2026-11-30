import type { ReferenceGenerator } from '../../src/modules/checkout/application/ports/reference-generator.port.js';

/** Referencias de pruebas: las que la prueba da primero y después `LAD-0000000001`, `LAD-0000000002`... */
export class SequentialReferenceGenerator implements ReferenceGenerator {
  private count = 0;

  constructor(private readonly scripted: readonly string[] = []) {}

  next(): string {
    const scripted = this.scripted[this.count];
    this.count += 1;
    return scripted ?? `LAD-${String(this.count).padStart(10, '0')}`;
  }
}
