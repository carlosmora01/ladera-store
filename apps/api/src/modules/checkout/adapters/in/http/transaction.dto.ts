import { z } from 'zod';

const money = z.strictObject({ amountInCents: z.int().nonnegative(), currency: z.literal('COP') });

/** `QuoteView` en el cable, para el documento OpenAPI y para comprobar las respuestas. */
export const quoteViewSchema = z.strictObject({
  lines: z.array(
    z.strictObject({
      productId: z.string(),
      name: z.string(),
      quantity: z.int(),
      unitPrice: money,
      lineTotal: money,
    }),
  ),
  bags: z.int(),
  productAmount: money,
  vat: money,
  baseFee: money,
  deliveryFee: money,
  total: money,
});

const status = z.enum(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']);
const deliveryStatus = z.enum(['PREPARING', 'ON_HOLD', 'SHIPPED', 'DELIVERED', 'CANCELLED']);
const window = { estimatedFrom: z.iso.datetime(), estimatedTo: z.iso.datetime() };

// La referencia: `LAD-` y diez caracteres del alfabeto de Crockford (sin I, L, O ni U).
const transactionBase = quoteViewSchema.extend({
  id: z.string(),
  reference: z.string().regex(/^LAD-[0-9A-HJKMNP-TV-Z]{10}$/),
  status,
  installments: z.int(),
  card: z.strictObject({ brand: z.string(), last4: z.string().regex(/^\d{4}$/) }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** Lo que ve quien pagó: `POST /transactions` y `POST /transactions/lookup`. */
export const ownerTransactionViewSchema = transactionBase.extend({
  customer: z.strictObject({ fullName: z.string(), email: z.string(), phone: z.string() }),
  shipping: z.strictObject({
    address: z.string(),
    addressDetail: z.string().optional(),
    city: z.string(),
    region: z.string(),
  }),
  reason: z.string().nullable(),
  delivery: z.strictObject({ status: deliveryStatus, ...window }).nullable(),
});

/** Lo que ve quien solo tiene el enlace: `GET /transactions/{id}`. */
export const publicTransactionViewSchema = transactionBase.extend({
  email: z.string(),
  delivery: z.strictObject({ status: deliveryStatus, city: z.string(), ...window }).nullable(),
});
