import { createSelector } from '@reduxjs/toolkit';

import { cartCount, priceCart, quantityInCart, type CartLine } from '../domain/cart';
import { findProduct, type Product } from '../domain/catalog';
import { isCardUsable } from '../domain/checkout';
import { api } from './api';
import type { CurrentPayment } from './app.actions';
import type { CheckoutAttempt } from './checkout.slice';
import type { RootState } from './root-reducer';

const NO_PRODUCTS: readonly Product[] = [];

const selectProductsResult = api.endpoints.listProducts.select();

export const selectProducts = createSelector([selectProductsResult], (result) => result.data ?? NO_PRODUCTS);

export const selectProductById = createSelector(
  [selectProducts, (_state: RootState, productId: string) => productId],
  (products, productId) => findProduct(products, productId),
);

export const selectCartLines = (state: RootState): CartLine[] => state.cart.lines;

export const selectCartCount = createSelector([selectCartLines], (lines) => cartCount(lines));

export const selectPricedCart = createSelector([selectCartLines, selectProducts], priceCart);

export const selectInCart = (state: RootState, productId: string): number =>
  quantityInCart(state.cart.lines, productId);

/** El intento de pago que no tuvo respuesta. */
export const selectInFlightAttempt = (state: RootState): CheckoutAttempt | null =>
  state.checkout.attempt?.inFlight ? state.checkout.attempt : null;

/** Las líneas que se van a pagar: las del intento en vuelo, la compra directa o el carrito. */
export const selectCheckoutLines = createSelector(
  [selectInFlightAttempt, (state: RootState) => state.checkout.source, selectCartLines],
  (attempt, source, cartLines): readonly CartLine[] => {
    if (attempt) return attempt.request.items;
    return source.type === 'direct'
      ? [{ productId: source.productId, quantity: source.quantity }]
      : cartLines;
  },
);

export const selectPricedCheckout = createSelector([selectCheckoutLines, selectProducts], priceCart);

export const selectCurrentPayment = (state: RootState): CurrentPayment | null => state.payment.current;

/** Hay un pago saliendo o ya en curso. */
export const selectHasPendingPayment = (state: RootState): boolean =>
  state.payment.paying || state.payment.current !== null;

/** El resumen está listo: entrega, tarjeta vigente y aceptación. */
export const selectCheckoutReady = (state: RootState, now: number): boolean =>
  state.checkout.delivery !== null &&
  state.checkout.acceptance !== null &&
  isCardUsable(state.checkout.card, now);
