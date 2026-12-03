// Dinero en centavos de COP, entero y no negativo; un monto inválido lanza RangeError.

export class Money {
  static readonly zero = new Money(0);

  readonly currency = 'COP';

  private constructor(private readonly cents: number) {}

  static ofCents(amountInCents: number): Money {
    if (!Number.isSafeInteger(amountInCents) || amountInCents < 0) {
      throw new RangeError(
        `Money must be a non-negative safe integer of cents, got ${String(amountInCents)}`,
      );
    }
    return new Money(amountInCents);
  }

  get amountInCents(): number {
    return this.cents;
  }

  add(other: Money): Money {
    return Money.ofCents(this.cents + other.cents);
  }

  times(factor: number): Money {
    if (!Number.isSafeInteger(factor) || factor < 0) {
      throw new RangeError(`Factor must be a non-negative safe integer, got ${String(factor)}`);
    }
    return Money.ofCents(this.cents * factor);
  }

  /** El porcentaje de este monto, redondeado al centavo más cercano. */
  percent(rate: number): Money {
    if (!Number.isSafeInteger(rate) || rate < 0) {
      throw new RangeError(`Rate must be a non-negative safe integer, got ${String(rate)}`);
    }
    return Money.ofCents(Math.round((this.cents * rate) / 100));
  }

  equals(other: Money): boolean {
    return this.cents === other.cents;
  }
}
