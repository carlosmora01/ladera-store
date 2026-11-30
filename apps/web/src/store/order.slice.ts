import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { OrderQuery } from '../domain/checkout';

export interface OrderState {
  query: OrderQuery | null;
}

const initialState: OrderState = { query: null };

export const orderSlice = createSlice({
  name: 'order',
  initialState,
  reducers: {
    queryChanged(state, { payload }: PayloadAction<OrderQuery>) {
      state.query = payload;
    },
    queryCleared(state) {
      state.query = null;
    },
  },
});

export const orderActions = orderSlice.actions;
export const orderReducer = orderSlice.reducer;
