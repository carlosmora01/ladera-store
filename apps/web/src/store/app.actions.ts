import { createAction } from '@reduxjs/toolkit';

import type { CardBrand } from '../domain/card';
import type { CartLine } from '../domain/cart';
import type { CheckoutSource } from '../domain/checkout';
import type { Transaction } from '../domain/transaction';

/** El pago en curso de este navegador. `email` es el que escribió la persona; `startedAt` es hora local. */
export interface CurrentPayment {
  transactionId: string;
  reference: string;
  email: string;
  startedAt: number;
  source: CheckoutSource;
  items: CartLine[];
  card: { brand: CardBrand; last4: string };
}

export const appStarted = createAction('app/started');
export const paymentRequested = createAction('payment/requested');
export const paymentStarted = createAction<CurrentPayment>('payment/started');
export const paymentFailed = createAction('payment/failed', (requestId: string | null = null) => ({
  payload: { requestId },
}));
export const paymentForgotten = createAction('payment/forgotten');

export const paymentSettled = createAction<{
  transaction: Transaction;
  settledAt: number;
  source: CheckoutSource;
  items: CartLine[];
}>('payment/settled');
