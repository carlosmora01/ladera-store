import type { CartLine } from '../../domain/cart';
import { MAX_BAGS_PER_COFFEE, MAX_COFFEES_PER_ORDER, findProduct, type Product } from '../../domain/catalog';
import type { Quote } from '../../domain/checkout';
import { DELIVERY_FEE_IN_CENTS } from '../../domain/money';
import { StoreApiError } from '../../ports/port.errors';

export const BASE_FEE_IN_CENTS = 290_000;
export const VAT_RATE_PERCENT = 19;

/** Cotiza con las reglas del backend: de 1 a 6 cafés distintos, de 1 a 5 bolsas, con stock. */
export function buildQuote(catalog: readonly Product[], items: readonly CartLine[]): Quote {
  const productIds = new Set(items.map((item) => item.productId));
  const validQuantities = items.every(
    (item) => Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= MAX_BAGS_PER_COFFEE,
  );
  if (
    items.length < 1 ||
    items.length > MAX_COFFEES_PER_ORDER ||
    productIds.size !== items.length ||
    !validQuantities
  ) {
    throw new StoreApiError('INVALID_ORDER', 400, { field: 'items' });
  }

  const priced = items.map((item) => {
    const product = findProduct(catalog, item.productId);
    if (!product) throw new StoreApiError('PRODUCT_NOT_FOUND', 404);
    return { product, quantity: item.quantity };
  });
  const shortages = priced
    .filter(({ product, quantity }) => product.stock < quantity)
    .map(({ product }) => ({ productId: product.id, available: product.stock }));
  if (shortages.length > 0) throw new StoreApiError('OUT_OF_STOCK', 409, { shortages });

  const lines = priced.map(({ product, quantity }) => ({
    productId: product.id,
    name: product.name,
    quantity,
    unitPriceInCents: product.priceInCents,
    lineTotalInCents: product.priceInCents * quantity,
  }));
  const productsInCents = lines.reduce((sum, line) => sum + line.lineTotalInCents, 0);
  const vatInCents = Math.round((productsInCents * VAT_RATE_PERCENT) / 100);
  return {
    lines,
    bags: lines.reduce((sum, line) => sum + line.quantity, 0),
    productsInCents,
    vatInCents,
    baseFeeInCents: BASE_FEE_IN_CENTS,
    deliveryFeeInCents: DELIVERY_FEE_IN_CENTS,
    totalInCents: productsInCents + vatInCents + BASE_FEE_IN_CENTS + DELIVERY_FEE_IN_CENTS,
  };
}
