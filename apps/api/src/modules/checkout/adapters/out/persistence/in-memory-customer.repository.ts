import { asInMemoryBatch } from '../../../../../shared/adapters/out/in-memory-write-batch.cast.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import type {
  CustomerPurchase,
  CustomerRepository,
} from '../../../application/ports/customer-repository.port.js';
import { customerKey, flatKey } from './checkout.keys.js';
import { mergeCustomerItem, toCustomerItem } from './customer.item-mapper.js';

/** Los mismos ítems que DynamoDB, en un `Map`. */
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
