import { z } from 'zod';

import {
  INSTALLMENTS,
  MAX_BAGS_PER_COFFEE,
  MAX_COFFEES_PER_ORDER,
} from '../../../domain/checkout.constants.js';
import { CustomerContact } from '../../../domain/customer-contact.value-object.js';
import { OrderLine } from '../../../domain/order-line.value-object.js';
import { checkOrderLines } from '../../../domain/quote.rules.js';
import { ShippingAddress } from '../../../domain/shipping-address.value-object.js';
import { fieldIssue } from './field-issue.mapper.js';

const orderItemSchema = z
  .strictObject({ productId: z.string().max(64), quantity: z.int().min(1).max(MAX_BAGS_PER_COFFEE) })
  .superRefine((item, context) => {
    const line = OrderLine.create(item);
    if (!line.ok) context.addIssue(fieldIssue(line.error));
  });

/** De 1 a 6 cafés distintos y de 1 a 5 bolsas de cada uno. */
export const orderItemsSchema = z
  .array(orderItemSchema)
  .min(1)
  .max(MAX_COFFEES_PER_ORDER)
  .superRefine((items, context) => {
    const checked = checkOrderLines(items);
    if (!checked.ok) context.addIssue({ code: 'custom', message: checked.error.message });
  });

export const quoteRequestSchema = z.strictObject({ items: orderItemsSchema });

const customerSchema = z
  .strictObject({ fullName: z.string().max(120), email: z.string().max(254), phone: z.string().max(20) })
  .superRefine((customer, context) => {
    const contact = CustomerContact.create(customer);
    if (!contact.ok) context.addIssue(fieldIssue(contact.error));
  });

const shippingSchema = z
  .strictObject({
    address: z.string().max(200),
    addressDetail: z.string().max(200).optional(),
    city: z.string().max(60),
    region: z.string().max(40),
  })
  .superRefine((shipping, context) => {
    const address = ShippingAddress.create(shipping);
    if (!address.ok) context.addIssue(fieldIssue(address.error));
  });

const paymentSchema = z.strictObject({
  cardToken: z.string().min(1).max(256),
  installments: z.int().min(INSTALLMENTS.min).max(INSTALLMENTS.max),
  acceptanceToken: z.string().min(1).max(2_048),
  personalAuthToken: z.string().min(1).max(2_048),
});

/** El cuerpo de `POST /transactions`; la clave de idempotencia va en la cabecera. */
export const placeOrderBodySchema = z.strictObject({
  items: orderItemsSchema,
  expectedTotalInCents: z.int().min(1),
  customer: customerSchema,
  shipping: shippingSchema,
  payment: paymentSchema,
});

export const lookUpRequestSchema = z.strictObject({
  reference: z.string().min(1).max(32),
  email: z.string().min(1).max(254),
});

export const transactionIdSchema = z.uuid();
export const idempotencyKeySchema = z.uuid();
