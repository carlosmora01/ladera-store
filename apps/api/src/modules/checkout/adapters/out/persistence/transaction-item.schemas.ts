import { z } from 'zod';

import { ENTITY_TYPES, TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';

const integer = z.number().int();
const isoDate = z.iso.datetime().transform((text) => new Date(text));
const text = z.string();

const shippingSchema = z.object({
  address: text,
  addressDetail: text.optional(),
  city: text,
  region: text,
});

export const transactionSchema = z.object({
  [TABLE.entityType]: z.literal(ENTITY_TYPES.transaction),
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
  // Las transacciones anteriores al IVA no lo tienen.
  vatInCents: integer.default(0),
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

export const deliverySchema = z.object({
  [TABLE.entityType]: z.literal(ENTITY_TYPES.delivery),
  id: text,
  transactionId: text,
  status: z.enum(['PREPARING', 'ON_HOLD', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
  address: shippingSchema,
  approvedAt: isoDate,
  estimatedFrom: isoDate,
  estimatedTo: isoDate,
  updatedAt: isoDate,
});

export const linkSchema = z.object({ transactionId: text });
export const referenceSchema = linkSchema.extend({ [TABLE.entityType]: z.literal(ENTITY_TYPES.reference) });
export const chargeSchema = linkSchema.extend({ [TABLE.entityType]: z.literal(ENTITY_TYPES.charge) });
export const idempotencySchema = z.object({
  [TABLE.entityType]: z.literal(ENTITY_TYPES.idempotency),
  requestHash: text,
  transactionId: text,
  expiresAt: integer,
});
