import { isAnyOf } from '@reduxjs/toolkit';

import { isFinalStatus } from '../../domain/transaction';
import { api } from '../api';
import { appStarted, paymentForgotten, paymentSettled, paymentStarted } from '../app.actions';
import type { AppStartListening } from '../make-store';

/** `normalMs` al principio; `slowMs` pasados `slowAfterMs` o tras una falla. */
export const PAYMENT_TIMING = { normalMs: 1_000, slowMs: 3_000, slowAfterMs: 15_000 };

const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'kind' in error &&
  error.kind === 'api' &&
  'code' in error &&
  error.code === 'TRANSACTION_NOT_FOUND';

/** Sondea el pago en curso hasta que sale de `PENDING` y lo cierra. */
export function registerPaymentWatcher(
  startListening: AppStartListening,
  deps: { timing: typeof PAYMENT_TIMING; now: () => number },
): void {
  const { timing, now } = deps;

  startListening({
    matcher: isAnyOf(appStarted, paymentStarted),
    effect: async (_action, listenerApi) => {
      listenerApi.cancelActiveListeners();
      const watched = listenerApi.getState().payment.current;
      if (!watched) return;
      const stillWatching = () =>
        listenerApi.getState().payment.current?.transactionId === watched.transactionId;

      let failed = false;
      while (stillWatching()) {
        try {
          const cached = api.endpoints.getTransaction.select(watched.transactionId)(
            listenerApi.getState(),
          ).data;
          const transaction =
            cached && isFinalStatus(cached.status)
              ? cached
              : await listenerApi.pause(
                  listenerApi
                    .dispatch(
                      api.endpoints.getTransaction.initiate(watched.transactionId, {
                        subscribe: false,
                        forceRefetch: true,
                      }),
                    )
                    .unwrap(),
                );
          failed = false;
          const current = listenerApi.getState().payment.current;
          if (current?.transactionId !== watched.transactionId) return;
          if (isFinalStatus(transaction.status)) {
            listenerApi.dispatch(
              paymentSettled({ transaction, settledAt: now(), source: current.source, items: current.items }),
            );
            listenerApi.dispatch(api.util.invalidateTags(['Product', 'Quote', 'LegalTerms']));
            return;
          }
        } catch (error) {
          if (listenerApi.signal.aborted) return;
          if (isNotFound(error)) {
            listenerApi.dispatch(paymentForgotten());
            return;
          }
          failed = true;
        }

        const slow = failed || now() - watched.startedAt >= timing.slowAfterMs;
        await listenerApi.delay(slow ? timing.slowMs : timing.normalMs);
      }
    },
  });
}
