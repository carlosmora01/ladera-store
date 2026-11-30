import { configureStore } from '@reduxjs/toolkit';

import { api, type ThunkExtra } from '../../src/store/api';
import { rootReducer, type RootState } from '../../src/store/root-reducer';
import type { Ports } from '../../src/ports/ports';
import { makeStubPorts } from './stub-ports';

/** Un store con el `rootReducer`, los puertos por `extraArgument` y el middleware de RTK Query. */
export function makeTestStore(options: { ports?: Ports; preloadedState?: Partial<RootState> } = {}) {
  const stub = makeStubPorts();
  const ports = options.ports ?? stub.ports;
  const extra: ThunkExtra = { ports };
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: options.preloadedState,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } }).concat(api.middleware),
  });
  return { store, stub, ports };
}

export type TestStore = ReturnType<typeof makeTestStore>['store'];
