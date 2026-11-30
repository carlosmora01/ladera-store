import { z } from 'zod';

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

export const deliverySchema = z.object({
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
export const idempotencySchema = z.object({ requestHash: text, transactionId: text, expiresAt: integer });
