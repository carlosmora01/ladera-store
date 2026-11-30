import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import type { CustomerPurchase } from '../../../application/ports/customer-repository.port.js';
import { customerKey } from './checkout.keys.js';
import { CUSTOMER_KEEPS_FIRST } from './customer-item.constants.js';

export function toCustomerItem(purchase: CustomerPurchase): Item {
  const at = purchase.at.toISOString();
  return {
    ...customerKey(purchase.email),
    [TABLE.entityType]: ENTITY_TYPES.customer,
    customerId: purchase.customerId,
    email: purchase.email,
    fullName: purchase.fullName,
    phone: purchase.phone,
    firstPurchaseAt: at,
    lastPurchaseAt: at,
  };
}

/** El ítem nuevo sobre el existente, que conserva lo primero que se guardó. */
export function mergeCustomerItem(existing: Item | undefined, incoming: Item): Item {
  if (existing === undefined) return incoming;
  const merged = { ...incoming };
  for (const attribute of CUSTOMER_KEEPS_FIRST) merged[attribute] = existing[attribute];
  return merged;
}
