import { combineReducers } from '@reduxjs/toolkit';

import { api } from './api';
import { cartReducer } from './cart.slice';
import { checkoutReducer } from './checkout.slice';
import { orderReducer } from './order.slice';
import { paymentReducer } from './payment.slice';

export const rootReducer = combineReducers({
  [api.reducerPath]: api.reducer,
  cart: cartReducer,
  checkout: checkoutReducer,
  payment: paymentReducer,
  order: orderReducer,
});

export type RootState = ReturnType<typeof rootReducer>;
