import {
  configureStore,
  createListenerMiddleware,
  type Middleware,
  type ThunkAction,
  type ThunkDispatch,
  type TypedStartListening,
  type UnknownAction,
} from '@reduxjs/toolkit';

import type { KeyValueStorage } from '../ports/key-value-storage.port';
import type { Ports } from '../ports/ports';
import { api, type ThunkExtra } from './api';
import { appStarted } from './app.actions';
import { registerPaymentWatcher, PAYMENT_TIMING } from './listeners/payment-watcher.listener';
import { registerPersistence } from './listeners/persistence.listener';
import { registerResumeAttempt } from './listeners/resume-attempt.listener';
import { loadProgress } from './persistence';
import { rootReducer, type RootState } from './root-reducer';

export type AppDispatch = ThunkDispatch<RootState, ThunkExtra, UnknownAction>;
export type AppThunk<Result = void> = ThunkAction<Result, RootState, ThunkExtra, UnknownAction>;
export type AppStartListening = TypedStartListening<RootState, AppDispatch>;
export type AppStore = ReturnType<typeof makeStore>;

/** Arma el store: rehidrata el progreso, registra los listeners y avisa que la app arrancó. */
export function makeStore(options: {
  ports: Ports;
  storage: KeyValueStorage;
  now?: () => number;
  timing?: Partial<typeof PAYMENT_TIMING>;
  devTools?: boolean;
  extraMiddleware?: Middleware[];
}) {
  const { ports, storage, now = Date.now, devTools = false, extraMiddleware = [] } = options;
  const extra: ThunkExtra = { ports, now };
  const listeners = createListenerMiddleware<RootState, AppDispatch>();

  const store = configureStore({
    reducer: rootReducer,
    preloadedState: loadProgress(storage, now()),
    devTools,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } })
        .prepend(listeners.middleware)
        .concat(api.middleware)
        .concat(extraMiddleware),
  });

  registerPersistence(listeners.startListening, { storage, now });
  registerPaymentWatcher(listeners.startListening, { timing: { ...PAYMENT_TIMING, ...options.timing }, now });
  registerResumeAttempt(listeners.startListening);
  store.dispatch(appStarted());
  return store;
}
