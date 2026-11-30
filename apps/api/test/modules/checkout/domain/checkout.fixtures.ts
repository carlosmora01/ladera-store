// Datos de prueba del dominio de checkout: el catálogo en centavos y atajos para armar pedidos y transacciones.
import { CustomerContact } from '../../../../src/modules/checkout/domain/customer-contact.value-object.js';
import { OrderLine } from '../../../../src/modules/checkout/domain/order-line.value-object.js';
import { Quote } from '../../../../src/modules/checkout/domain/quote.value-object.js';
import type { CatalogItem } from '../../../../src/modules/checkout/domain/quote.types.js';
import { Reference } from '../../../../src/modules/checkout/domain/reference.value-object.js';
import { ShippingAddress } from '../../../../src/modules/checkout/domain/shipping-address.value-object.js';
import { Transaction } from '../../../../src/modules/checkout/domain/transaction.entity.js';
import type { TransactionSnapshot } from '../../../../src/modules/checkout/domain/transaction.types.js';
import type { Result } from '../../../../src/shared/domain/result.js';

export const NOW = new Date('2026-12-01T15:00:00.000Z');
export const LATER = new Date('2026-12-01T15:10:00.000Z');

export const PINK_BOURBON = 'pink-bourbon-huila';
export const GEISHA = 'geisha-narino';
export const SIDRA = 'sidra-antioquia';
export const CATURRA = 'caturra-natural-cauca';

export const CATALOG: readonly CatalogItem[] = [
  { productId: PINK_BOURBON, name: 'Pink Bourbon', priceInCents: 6_800_000, stock: 24 },
  { productId: GEISHA, name: 'Geisha', priceInCents: 9_600_000, stock: 3 },
  { productId: 'castillo-honey-tolima', name: 'Castillo Honey', priceInCents: 5_200_000, stock: 41 },
  { productId: CATURRA, name: 'Caturra Natural', priceInCents: 6_100_000, stock: 0 },
  { productId: 'tipica-sierra-nevada', name: 'Típica', priceInCents: 4_800_000, stock: 57 },
  { productId: SIDRA, name: 'Sidra', priceInCents: 8_400_000, stock: 12 },
];

/** Saca el valor de un Ok; si la prueba esperaba un Ok y llegó un Err, falla con el error. */
export function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`Expected Ok, got Err: ${JSON.stringify(result.error)}`);
  return result.value;
}

/** Saca el error de un Err; si la prueba esperaba un Err y llegó un Ok, falla. */
export function unwrapErr<T, E>(result: Result<T, E>): E {
  if (result.ok) throw new Error('Expected Err, got Ok');
  return result.error;
}

export function line(productId: string, quantity: number): OrderLine {
  return unwrap(OrderLine.create({ productId, quantity }));
}

export function aQuote(): Quote {
  return unwrap(Quote.calculate([line(PINK_BOURBON, 2), line(GEISHA, 1), line(SIDRA, 1)], CATALOG));
}

export function aShippingAddress(): ShippingAddress {
  return unwrap(
    ShippingAddress.create({
      address: 'Carrera 7 # 71-21',
      addressDetail: 'Torre B, apto 502',
      city: 'Bogotá',
      region: 'Bogotá D. C.',
    }),
  );
}

export function aCustomer(): CustomerContact & { customerId: string } {
  const contact = unwrap(
    CustomerContact.create({ fullName: 'Ana María Torres', email: 'Ana@Example.com', phone: '3001234567' }),
  );
  return { ...contact, customerId: 'CUS-1a2b3c4d5e6f7a8b9c0d' };
}

export function aReference(): Reference {
  return unwrap(Reference.parse('LAD-7K2Q9DXM4P'));
}

export function aPendingTransaction(): Transaction {
  return unwrap(
    Transaction.place({
      id: '0193b2a0-7c1e-7f3a-9d2b-4e5f6a7b8c9d',
      reference: aReference(),
      quote: aQuote(),
      customer: aCustomer(),
      shipping: aShippingAddress(),
      installments: 3,
      now: NOW,
    }),
  );
}

/** Una transacción en el estado pedido: parte de una PENDING y le cambia lo que haga falta. */
export function aTransaction(overrides: Partial<TransactionSnapshot> = {}): Transaction {
  return Transaction.restore({ ...aPendingTransaction().toSnapshot(), ...overrides });
}
