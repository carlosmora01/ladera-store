import { z } from 'zod';

import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Item } from '../../../../../shared/infrastructure/dynamodb/table.types.js';
import { Delivery, type DeliverySnapshot } from '../../../domain/delivery.entity.js';
import { Transaction, type TransactionSnapshot } from '../../../domain/transaction.entity.js';
import type { ShippingAddress } from '../../../domain/shipping-address.value-object.js';
import {
  PENDING_INDEX_PARTITION,
  chargeKey,
  deliveryKey,
  idempotencyKey,
  pendingIndexSortKey,
  referenceKey,
  transactionKey,
} from './checkout.keys.js';

const integer = z.number().int();
const isoDate = z.iso.datetime().transform((text) => new Date(text));
const text = z.string();

const shippingSchema = z.object({
  address: text,
  addressDetail: text.optional(),
  city: text,
  region: text,
});

const transactionSchema = z.object({
  id: text,
  reference: text,
  status: z.enum(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']),
  closedBy: z.enum(['gateway', 'store']).nullable(),
  lines: z.array(
    z.object({
      productId: text,
      name: text,
      quantity: integer,
      unitPriceInCents: integer,
      lineTotalInCents: integer,
    }),
  ),
  bags: integer,
  productAmountInCents: integer,
  baseFeeInCents: integer,
  deliveryFeeInCents: integer,
  totalInCents: integer,
  customer: z.object({ customerId: text, fullName: text, email: text, phone: text }),
  shipping: shippingSchema,
  installments: integer,
  chargeId: text.nullable(),
  card: z.object({ brand: text, last4: text }).nullable(),
  reason: text.nullable(),
  stockReserved: z.boolean(),
  version: integer,
  createdAt: isoDate,
  updatedAt: isoDate,
});

const deliverySchema = z.object({
  id: text,
  transactionId: text,
  status: z.enum(['PREPARING', 'ON_HOLD', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
  address: shippingSchema,
  approvedAt: isoDate,
  estimatedFrom: isoDate,
  estimatedTo: isoDate,
  updatedAt: isoDate,
});

const linkSchema = z.object({ transactionId: text });
const idempotencySchema = z.object({ requestHash: text, transactionId: text, expiresAt: integer });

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
  return Delivery.restore(deliverySchema.parse(raw));
}

/** La referencia y el cobro apuntan a su transacción. */
export const toReferenceItem = (reference: string, transactionId: string): Item => ({
  ...referenceKey(reference),
  transactionId,
});
export const toChargeItem = (chargeId: string, transactionId: string): Item => ({
  ...chargeKey(chargeId),
  transactionId,
});
export const fromLinkItem = (raw: unknown): string => linkSchema.parse(raw).transactionId;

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
