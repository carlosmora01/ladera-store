import { describeTransactionLifecycleContract } from './transaction-lifecycle.contract.js';
import { describeTransactionPlacementContract } from './transaction-placement.contract.js';
import type { CheckoutPersistenceFixture } from './persistence.fixtures.js';

/** La misma batería contra cada implementación de `TransactionRepository`. */
export function describeTransactionRepositoryContract(
  name: string,
  factory: () => CheckoutPersistenceFixture,
): void {
  describeTransactionPlacementContract(name, factory);
  describeTransactionLifecycleContract(name, factory);
}
