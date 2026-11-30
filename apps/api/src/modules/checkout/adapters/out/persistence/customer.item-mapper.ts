import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import type { CustomerPurchase } from '../../../application/ports/customer-repository.port.js';
import { customerKey } from './checkout.keys.js';

/** Lo que una segunda compra no cambia. */
export const CUSTOMER_KEEPS_FIRST = ['customerId', 'firstPurchaseAt'] as const;

export function toCustomerItem(purchase: CustomerPurchase): Item {
  const at = purchase.at.toISOString();
  return {
    ...customerKey(purchase.email),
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
