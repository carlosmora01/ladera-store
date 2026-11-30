import { asDynamoBatch } from '../../../../../shared/adapters/out/dynamo.unit-of-work.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import type {
  CustomerPurchase,
  CustomerRepository,
} from '../../../application/ports/customer-repository.port.js';
import { customerKey } from './checkout.keys.js';
import { CUSTOMER_KEEPS_FIRST, toCustomerItem } from './customer.item-mapper.js';
import { setAttributes } from './item-update.expression.js';

export class DynamoCustomerRepository implements CustomerRepository {
  stageUpsert(batch: WriteBatch, customer: CustomerPurchase): void {
    asDynamoBatch(batch).update(
      customerKey(customer.email),
      setAttributes(toCustomerItem(customer), { keepFirst: CUSTOMER_KEEPS_FIRST }),
    );
  }
}
