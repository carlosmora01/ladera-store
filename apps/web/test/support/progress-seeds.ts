import type { UnknownAction } from '@reduxjs/toolkit';

import type { FakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import type { KeyValueStorage } from '../../src/ports/key-value-storage.port';
import { newIdempotencyKey } from '../../src/domain/ids';
import type { Transaction } from '../../src/domain/transaction';
import { paymentSettled, paymentStarted, type CurrentPayment } from '../../src/store/app.actions';
import { paymentActions } from '../../src/store/payment.slice';
import { saveProgress } from '../../src/store/persistence';
import { rootReducer, type RootState } from '../../src/store/root-reducer';
import { PINK, SLOW_TOKEN, requestFor } from './fake-store-harness';
import { makeTransaction } from './transaction-fixtures';

/** Guarda en `storage` el progreso que dejarían estas acciones, sin armar un store. */
export function saveSeed(storage: KeyValueStorage, now: number, actions: UnknownAction[]): RootState {
  const initial = rootReducer(undefined, { type: '@@seed' });
  const state = actions.reduce<RootState>((current, action) => rootReducer(current, action), initial);
  saveProgress(storage, state, now);
  return state;
}

/** Un pago aprobado y ya resuelto, con su aviso todavía pendiente salvo que se pida lo contrario. */
export function seedApprovedPurchase(
  storage: KeyValueStorage,
  now: number,
  options: { toastPending?: boolean } = {},
): { current: CurrentPayment; transaction: Transaction } {
  const current: CurrentPayment = {
    transactionId: '0191c3a2-7b1e-7c3a-9d5e-3f2a1b0c9d8e',
    reference: 'LAD-7K2Q9DXM4P',
    email: 'ana@example.com',
    startedAt: now,
    source: { type: 'cart' },
    items: [{ productId: PINK, quantity: 2 }],
    card: { brand: 'VISA', last4: '4242' },
  };
  const transaction = makeTransaction({ id: current.transactionId, status: 'APPROVED' });
  saveSeed(storage, now, [
    paymentStarted(current),
    paymentSettled({ transaction, settledAt: now, source: current.source, items: current.items }),
    ...(options.toastPending === false ? [paymentActions.settledToastDismissed()] : []),
  ]);
  return { current, transaction };
}

/** Un pago que sigue `PENDING` en el doble (tarjeta lenta) y que el navegador ya tenía en curso. */
export async function seedPendingPayment(
  storeApi: FakeStoreApi,
  storage: KeyValueStorage,
  now: number,
  before: UnknownAction[] = [],
): Promise<{ current: CurrentPayment; transaction: Transaction }> {
  const items = [{ productId: PINK, quantity: 2 }];
  const request = await requestFor(storeApi, items, SLOW_TOKEN);
  const { transaction } = await storeApi.placeOrder(request, newIdempotencyKey());
  const current: CurrentPayment = {
    transactionId: transaction.id,
    reference: transaction.reference,
    email: request.customer.email,
    startedAt: now,
    source: { type: 'cart' },
    items,
    card: { brand: 'VISA', last4: '0002' },
  };
  saveSeed(storage, now, [...before, paymentStarted(current)]);
  return { current, transaction };
}
