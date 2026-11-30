import { asDynamoBatch } from '../../../../../shared/adapters/out/dynamo-write-batch.cast.js';
import type { WriteBatch } from '../../../../../shared/application/ports/unit-of-work.port.js';
import { setAttributes } from '../../../../../shared/infrastructure/dynamodb/item-update.expression.js';
import type {
  CustomerPurchase,
  CustomerRepository,
} from '../../../application/ports/customer-repository.port.js';
import { customerKey } from './checkout.keys.js';
import { CUSTOMER_KEEPS_FIRST } from './customer-item.constants.js';
import { toCustomerItem } from './customer.item-mapper.js';

export class DynamoCustomerRepository implements CustomerRepository {
  stageUpsert(batch: WriteBatch, customer: CustomerPurchase): void {
    asDynamoBatch(batch).update(
      customerKey(customer.email),
      setAttributes(toCustomerItem(customer), { keepFirst: CUSTOMER_KEEPS_FIRST }),
    );
  }
}
