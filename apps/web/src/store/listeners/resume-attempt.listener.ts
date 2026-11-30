import { appStarted } from '../app.actions';
import type { AppStartListening } from '../make-store';
import { payOrder } from '../pay-order.thunk';

/** Al arrancar con un intento sin respuesta, lo reenvía tal cual. */
export function registerResumeAttempt(startListening: AppStartListening): void {
  startListening({
    actionCreator: appStarted,
    effect: (_action, listenerApi) => {
      const { checkout, payment } = listenerApi.getState();
      if (checkout.attempt?.inFlight && !payment.paying && payment.current === null) {
        void listenerApi.dispatch(payOrder());
      }
    },
  });
}
