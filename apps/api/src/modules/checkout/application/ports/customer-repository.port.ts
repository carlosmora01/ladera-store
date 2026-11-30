import type { WriteBatch } from '../../../../shared/application/ports/unit-of-work.port.js';

export interface CustomerPurchase {
  readonly customerId: string;
  readonly email: string;
  readonly fullName: string;
  readonly phone: string;
  /** Cuándo compró. */
  readonly at: Date;
}

export interface CustomerRepository {
  /** Crea o actualiza al cliente por su correo; conserva el `customerId` y la primera compra si ya existía. */
  stageUpsert(batch: WriteBatch, customer: CustomerPurchase): void;
}
