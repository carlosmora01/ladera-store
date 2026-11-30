import { asInMemoryBatch } from '../../../../../shared/adapters/out/in-memory.unit-of-work.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.js';
import type {
  CustomerPurchase,
  CustomerRepository,
} from '../../../application/ports/customer-repository.port.js';
import { customerKey, flatKey } from './checkout.keys.js';
import { mergeCustomerItem, toCustomerItem } from './customer.item-mapper.js';

/** Guarda los mismos ítems que DynamoDB en un `Map` que se puede inspeccionar. */
export class InMemoryCustomerRepository implements CustomerRepository {
  constructor(private readonly store: Map<string, Item> = new Map()) {}

  stageUpsert(batch: WriteBatch, customer: CustomerPurchase): void {
    const flat = flatKey(customerKey(customer.email));
    const incoming = toCustomerItem(customer);
    asInMemoryBatch(batch).stage({
      key: customerKey(customer.email),
      tag: 'customer',
      check: () => 'ok',
      apply: () => {
        this.store.set(flat, structuredClone(mergeCustomerItem(this.store.get(flat), incoming)));
      },
    });
  }
}
