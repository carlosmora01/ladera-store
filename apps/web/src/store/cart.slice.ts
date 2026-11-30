import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import {
  addToCart,
  applyShortages,
  describeAdjustments,
  reconcileWithStock,
  removeLine,
  setLineQuantity,
  subtractLines,
  type CartLine,
  type Shortage,
} from '../domain/cart';
import type { Product } from '../domain/catalog';
import { api } from './api';
import { paymentSettled } from './app.actions';

export interface CartState {
  lines: CartLine[];
  notice: string | null;
}

const initialState: CartState = { lines: [], notice: null };

interface QuantityPayload {
  productId: string;
  quantity: number;
  stock: number;
}

export const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    itemAdded(state, { payload }: PayloadAction<QuantityPayload>) {
      state.lines = addToCart(state.lines, payload.productId, payload.quantity, payload.stock);
    },
    quantityChanged(state, { payload }: PayloadAction<QuantityPayload>) {
      state.lines = setLineQuantity(state.lines, payload.productId, payload.quantity, payload.stock);
    },
    itemRemoved(state, { payload }: PayloadAction<string>) {
      state.lines = removeLine(state.lines, payload);
    },
    noticeDismissed(state) {
      state.notice = null;
    },
    shortagesApplied(state, { payload }: PayloadAction<{ shortages: Shortage[]; products: Product[] }>) {
      const { lines, adjusted } = applyShortages(state.lines, payload.shortages, payload.products);
      state.lines = lines;
      if (adjusted.length > 0) state.notice = describeAdjustments(adjusted);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(paymentSettled, (state, { payload }) => {
        if (payload.transaction.status === 'APPROVED' && payload.source.type === 'cart') {
          state.lines = subtractLines(state.lines, payload.items);
        }
      })
      .addMatcher(api.endpoints.listProducts.matchFulfilled, (state, { payload }) => {
        const { lines, adjusted } = reconcileWithStock(state.lines, payload);
        state.lines = lines;
        if (adjusted.length > 0) state.notice = describeAdjustments(adjusted);
      });
  },
});

export const cartActions = cartSlice.actions;
export const cartReducer = cartSlice.reducer;
