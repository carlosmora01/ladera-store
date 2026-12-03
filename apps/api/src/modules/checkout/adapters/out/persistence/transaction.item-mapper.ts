import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import { Delivery } from '../../../domain/delivery.entity.js';
import type { DeliverySnapshot } from '../../../domain/delivery.types.js';
import type { ShippingAddress } from '../../../domain/shipping-address.value-object.js';
import { Transaction } from '../../../domain/transaction.entity.js';
import type { TransactionSnapshot } from '../../../domain/transaction.types.js';
import { PENDING_INDEX_PARTITION } from './checkout-persistence.constants.js';
import type { LinkEntityType } from './checkout-persistence.types.js';
import {
  chargeKey,
  deliveryKey,
  idempotencyKey,
  pendingIndexSortKey,
  referenceKey,
  transactionKey,
} from './checkout.keys.js';
import {
  chargeSchema,
  deliverySchema,
  idempotencySchema,
  referenceSchema,
  transactionSchema,
} from './transaction-item.schemas.js';

// Sin detalle de dirección, el atributo no existe.
function shippingItem(shipping: ShippingAddress): Item {
  const { address, addressDetail, city, region } = shipping;
  return { address, ...(addressDetail === undefined ? {} : { addressDetail }), city, region };
}

/** Un ítem por transacción; los nulos permiten que una escritura posterior borre un valor. */
export function toTransactionItem(snapshot: TransactionSnapshot): Item {
  const { quote, customer } = snapshot;
  return {
    ...transactionKey(snapshot.id),
    [TABLE.entityType]: ENTITY_TYPES.transaction,
    ...(snapshot.status === 'PENDING'
      ? {
          [TABLE.gsi1pk]: PENDING_INDEX_PARTITION,
          [TABLE.gsi1sk]: pendingIndexSortKey(snapshot.createdAt, snapshot.id),
        }
      : {}),
    id: snapshot.id,
    reference: snapshot.reference,
    status: snapshot.status,
    closedBy: snapshot.closedBy,
    lines: quote.lines.map((line) => ({ ...line })),
    bags: quote.bags,
    productAmountInCents: quote.productAmountInCents,
    vatInCents: quote.vatInCents,
    baseFeeInCents: quote.baseFeeInCents,
    deliveryFeeInCents: quote.deliveryFeeInCents,
    totalInCents: quote.totalInCents,
    customer: {
      customerId: customer.customerId,
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone,
    },
    shipping: shippingItem(snapshot.shipping),
    installments: snapshot.installments,
    chargeId: snapshot.chargeId,
    card: snapshot.card === null ? null : { brand: snapshot.card.brand, last4: snapshot.card.last4 },
    reason: snapshot.reason,
    stockReserved: snapshot.stockReserved,
    version: snapshot.version,
    createdAt: snapshot.createdAt.toISOString(),
    updatedAt: snapshot.updatedAt.toISOString(),
  };
}

export function fromTransactionItem(raw: unknown): Transaction {
  const item = transactionSchema.parse(raw);
  return Transaction.restore({
    id: item.id,
    reference: item.reference,
    status: item.status,
    closedBy: item.closedBy,
    quote: {
      lines: item.lines,
      bags: item.bags,
      productAmountInCents: item.productAmountInCents,
      vatInCents: item.vatInCents,
      baseFeeInCents: item.baseFeeInCents,
      deliveryFeeInCents: item.deliveryFeeInCents,
      totalInCents: item.totalInCents,
    },
    customer: item.customer,
    shipping: item.shipping,
    installments: item.installments,
    chargeId: item.chargeId,
    card: item.card,
    reason: item.reason,
    stockReserved: item.stockReserved,
    version: item.version,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
}

export function toDeliveryItem(snapshot: DeliverySnapshot): Item {
  return {
    ...deliveryKey(snapshot.transactionId),
    [TABLE.entityType]: ENTITY_TYPES.delivery,
    id: snapshot.id,
    transactionId: snapshot.transactionId,
    status: snapshot.status,
    address: shippingItem(snapshot.address),
    approvedAt: snapshot.approvedAt.toISOString(),
    estimatedFrom: snapshot.estimatedFrom.toISOString(),
    estimatedTo: snapshot.estimatedTo.toISOString(),
    updatedAt: snapshot.updatedAt.toISOString(),
  };
}

export function fromDeliveryItem(raw: unknown): Delivery {
  const item = deliverySchema.parse(raw);
  return Delivery.restore({
    id: item.id,
    transactionId: item.transactionId,
    status: item.status,
    address: item.address,
    approvedAt: item.approvedAt,
    estimatedFrom: item.estimatedFrom,
    estimatedTo: item.estimatedTo,
    updatedAt: item.updatedAt,
  });
}

/** La referencia y el cobro apuntan a su transacción. */
export const toReferenceItem = (reference: string, transactionId: string): Item => ({
  ...referenceKey(reference),
  [TABLE.entityType]: ENTITY_TYPES.reference,
  transactionId,
});
export const toChargeItem = (chargeId: string, transactionId: string): Item => ({
  ...chargeKey(chargeId),
  [TABLE.entityType]: ENTITY_TYPES.charge,
  transactionId,
});
/** El id de la transacción a la que apunta una referencia o un cobro, según el tipo esperado. */
export const fromLinkItem = (raw: unknown, entityType: LinkEntityType): string =>
  (entityType === ENTITY_TYPES.reference ? referenceSchema : chargeSchema).parse(raw).transactionId;

/** El TTL de DynamoDB pide segundos de época. */
export const epochSeconds = (date: Date): number => Math.floor(date.getTime() / 1000);

export function toIdempotencyItem(input: {
  key: string;
  requestHash: string;
  transactionId: string;
  expiresAt: Date;
}): Item {
  return {
    ...idempotencyKey(input.key),
    [TABLE.entityType]: ENTITY_TYPES.idempotency,
    requestHash: input.requestHash,
    transactionId: input.transactionId,
    [TABLE.ttl]: epochSeconds(input.expiresAt),
  };
}

/** La clave guardada, o `null` si ya venció. */
export function fromIdempotencyItem(
  raw: unknown,
  now: Date,
): { requestHash: string; transactionId: string } | null {
  const { requestHash, transactionId, expiresAt } = idempotencySchema.parse(raw);
  return expiresAt <= epochSeconds(now) ? null : { requestHash, transactionId };
}
