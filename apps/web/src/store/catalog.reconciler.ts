import { reconcileWithStock, describeAdjustments, maxAddable, type CartLine } from '../domain/cart';
import { MAX_BAGS_PER_COFFEE, findProduct, type Product } from '../domain/catalog';
import { limitDirectSource } from './checkout.slice';
import type { RootState } from './root-reducer';

const sameLines = (a: readonly CartLine[], b: readonly CartLine[]): boolean =>
  a.length === b.length &&
  a.every((line, index) => line.productId === b[index]?.productId && line.quantity === b[index].quantity);

/** Los cafés de un pago en curso o de un intento sin respuesta. */
function paymentProductIds(state: RootState): Set<string> {
  const { attempt } = state.checkout;
  const items = [
    ...(state.payment.current?.items ?? []),
    ...(attempt?.inFlight ? attempt.request.items : []),
  ];
  return new Set(items.map((item) => item.productId));
}

/** Ajusta el carrito y la compra directa al catálogo recién llegado, sin tocar lo que se está pagando. */
export function reconcileWithCatalog(state: RootState, products: readonly Product[]): RootState {
  const paying = paymentProductIds(state);
  const catalog = products.map((product) =>
    paying.has(product.id) ? { ...product, stock: MAX_BAGS_PER_COFFEE } : product,
  );

  const { lines, adjusted } = reconcileWithStock(state.cart.lines, catalog);
  const cart = sameLines(lines, state.cart.lines)
    ? state.cart
    : {
        lines,
        notice: adjusted.length > 0 ? describeAdjustments(adjusted) : state.cart.notice,
      };

  const { source } = state.checkout;
  const product = source.type === 'direct' ? findProduct(catalog, source.productId) : undefined;
  const limited = limitDirectSource(source, product ? maxAddable(product.stock, 0) : 0);
  const checkout = limited === source ? state.checkout : { ...state.checkout, source: limited };

  return cart === state.cart && checkout === state.checkout ? state : { ...state, cart, checkout };
}
