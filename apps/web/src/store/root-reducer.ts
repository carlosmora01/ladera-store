import { combineReducers, type UnknownAction } from '@reduxjs/toolkit';

import { isFinalStatus } from '../domain/transaction';
import { api } from './api';
import { paymentSettled } from './app.actions';
import { cartReducer } from './cart.slice';
import { reconcileWithCatalog } from './catalog.reconciler';
import { checkoutReducer } from './checkout.slice';
import { orderReducer } from './order.slice';
import { paymentReducer } from './payment.slice';

const combined = combineReducers({
  [api.reducerPath]: api.reducer,
  cart: cartReducer,
  checkout: checkoutReducer,
  payment: paymentReducer,
  order: orderReducer,
});

export type RootState = ReturnType<typeof combined>;

const IGNORED_SETTLEMENT = { type: 'payment/settledIgnored' };

/** Un cierre vale solo para el pago en curso y con un estado final. */
function isStaleSettlement(
  state: RootState | Partial<RootState> | undefined,
  action: UnknownAction,
): boolean {
  if (!paymentSettled.match(action)) return false;
  const { transaction } = action.payload;
  return !isFinalStatus(transaction.status) || state?.payment?.current?.transactionId !== transaction.id;
}

/** Los slices más las reglas que miran a varios: cierres únicos y catálogo sin tocar lo que se paga. */
export function rootReducer(
  state: RootState | Partial<RootState> | undefined,
  action: UnknownAction,
): RootState {
  const effective = isStaleSettlement(state, action) ? IGNORED_SETTLEMENT : action;
  const next = combined(state, effective);
  return api.endpoints.listProducts.matchFulfilled(effective)
    ? reconcileWithCatalog(next, effective.payload)
    : next;
}
