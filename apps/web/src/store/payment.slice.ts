import { createSlice } from '@reduxjs/toolkit';

import type { CartLine } from '../domain/cart';
import type { CheckoutSource } from '../domain/checkout';
import { isFinalStatus, type FinalStatus } from '../domain/transaction';
import {
  paymentFailed,
  paymentForgotten,
  paymentRequested,
  paymentSettled,
  paymentStarted,
  type CurrentPayment,
} from './app.actions';
import { checkoutActions } from './checkout.slice';

export interface SettledPayment extends CurrentPayment {
  status: FinalStatus;
  settledAt: number;
  /** El aviso de pago resuelto todavía no se cerró. */
  toastPending: boolean;
}

export interface LastPurchase {
  transactionId: string;
  reference: string;
  email: string;
  items: CartLine[];
  source: CheckoutSource;
}

export interface PaymentState {
  paying: boolean;
  current: CurrentPayment | null;
  lastSettled: SettledPayment | null;
  lastPurchase: LastPurchase | null;
  /** El `requestId` del último fallo que el API no explicó (código desconocido o 5xx), para depurar. */
  lastFailureRequestId: string | null;
}

const initialState: PaymentState = {
  paying: false,
  current: null,
  lastSettled: null,
  lastPurchase: null,
  lastFailureRequestId: null,
};

export const paymentSlice = createSlice({
  name: 'payment',
  initialState,
  reducers: {
    lastPurchaseDismissed(state) {
      state.lastPurchase = null;
    },
    settledToastDismissed(state) {
      if (state.lastSettled) state.lastSettled.toastPending = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(paymentRequested, (state) => {
        state.paying = true;
        state.lastFailureRequestId = null;
      })
      .addCase(paymentStarted, (state, { payload }) => {
        state.current = payload;
        state.paying = false;
      })
      .addCase(paymentFailed, (state, { payload }) => {
        state.paying = false;
        state.lastFailureRequestId = payload.requestId;
      })
      .addCase(paymentForgotten, (state) => {
        state.current = null;
      })
      .addCase(paymentSettled, (state, { payload }) => {
        const { current } = state;
        const { transaction, settledAt } = payload;
        if (!isFinalStatus(transaction.status) || current?.transactionId !== transaction.id) return;
        state.lastSettled = { ...current, status: transaction.status, settledAt, toastPending: true };
        if (transaction.status === 'APPROVED') {
          const { transactionId, reference, email, items, source } = current;
          state.lastPurchase = { transactionId, reference, email, items, source };
        }
        state.current = null;
        state.paying = false;
      })
      .addCase(checkoutActions.started, (state) => {
        state.lastPurchase = null;
      });
  },
});

export const paymentActions = paymentSlice.actions;
export const paymentReducer = paymentSlice.reducer;
