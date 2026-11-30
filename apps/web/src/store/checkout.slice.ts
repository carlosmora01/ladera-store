import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { CardBrand } from '../domain/card';
import type { Acceptance, CardSummary, CheckoutSource, PlaceOrderRequest } from '../domain/checkout';
import { isFinalStatus } from '../domain/transaction';
import type { DeliveryForm } from '../domain/validation';
import { paymentSettled } from './app.actions';
import { cartActions } from './cart.slice';

export interface CheckoutAttempt {
  key: string;
  fingerprint: string;
  request: PlaceOrderRequest;
  source: CheckoutSource;
  card: { brand: CardBrand; last4: string };
  /** Cuándo se creó (ms); el intento vence 24 h después, sin importar cuántas veces se guarde el progreso. */
  createdAt: number;
  /** `true` mientras el API no haya respondido. */
  inFlight: boolean;
}

export interface CheckoutState {
  source: CheckoutSource;
  delivery: DeliveryForm | null;
  rememberDelivery: boolean;
  card: CardSummary | null;
  acceptance: Acceptance | null;
  /** El progreso trajo un checkout a medias. */
  restored: boolean;
  attempt: CheckoutAttempt | null;
}

const initialState: CheckoutState = {
  source: { type: 'cart' },
  delivery: null,
  rememberDelivery: false,
  card: null,
  acceptance: null,
  restored: false,
  attempt: null,
};

/** Baja la compra directa a `allowed` bolsas; con cero vuelve al carrito. */
export function limitDirectSource(source: CheckoutSource, allowed: number): CheckoutSource {
  if (source.type !== 'direct') return source;
  if (allowed <= 0) return { type: 'cart' };
  return allowed < source.quantity ? { ...source, quantity: allowed } : source;
}

export const checkoutSlice = createSlice({
  name: 'checkout',
  initialState,
  reducers: {
    started(state, { payload }: PayloadAction<CheckoutSource>) {
      state.source = payload;
      state.restored = false;
    },
    detailsSubmitted(
      state,
      {
        payload,
      }: PayloadAction<{
        delivery: DeliveryForm;
        card: CardSummary;
        acceptance: Acceptance;
        remember: boolean;
      }>,
    ) {
      const { token, brand, last4, holder, installments, expiresAt } = payload.card;
      state.delivery = payload.delivery;
      state.card = { token, brand, last4, holder, installments, expiresAt };
      state.acceptance = payload.acceptance;
      state.rememberDelivery = payload.remember;
    },
    deliveryForgotten(state) {
      state.delivery = null;
      state.rememberDelivery = false;
    },
    cardDiscarded(state) {
      state.card = null;
      state.acceptance = null;
    },
    attemptStarted(state, { payload }: PayloadAction<Omit<CheckoutAttempt, 'inFlight'>>) {
      const { key, fingerprint, request, source, card, createdAt } = payload;
      state.attempt = {
        key,
        fingerprint,
        request: { ...request, items: [...request.items] },
        source: { ...source },
        card: { ...card },
        createdAt,
        inFlight: true,
      };
    },
    attemptAnswered(state) {
      if (state.attempt) state.attempt.inFlight = false;
    },
    attemptDiscarded(state) {
      state.attempt = null;
    },
    closed(state) {
      state.source = { type: 'cart' };
      state.restored = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(cartActions.shortagesApplied, (state, { payload }) => {
        if (state.source.type !== 'direct') return;
        const { productId } = state.source;
        const shortage = payload.shortages.find((candidate) => candidate.productId === productId);
        if (shortage) state.source = limitDirectSource(state.source, shortage.available);
      })
      .addCase(paymentSettled, (state, { payload }) => {
        if (!isFinalStatus(payload.transaction.status)) return;
        state.card = null;
        state.acceptance = null;
        state.attempt = null;
        if (payload.transaction.status !== 'APPROVED') return;
        state.source = { type: 'cart' };
        if (!state.rememberDelivery) state.delivery = null;
      });
  },
});

export const checkoutActions = checkoutSlice.actions;
export const checkoutReducer = checkoutSlice.reducer;
