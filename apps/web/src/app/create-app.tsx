import type { Middleware } from '@reduxjs/toolkit';
import type { ReactElement } from 'react';
import { Provider } from 'react-redux';
import {
  createBrowserRouter,
  createMemoryRouter,
  RouterProvider,
  type DataRouter,
  type InitialEntry,
} from 'react-router';

import type { KeyValueStorage } from '../ports/key-value-storage.port';
import type { Ports } from '../ports/ports';
import type { PAYMENT_TIMING } from '../store/listeners/payment-watcher.listener';
import { makeStore, type AppStore } from '../store/make-store';
import { PortsProvider } from './ports-context';
import { routes } from './routes';

/** Arma el store, el router y el árbol de la app: la raíz de composición. */
export function createApp(options: {
  ports: Ports;
  storage: KeyValueStorage;
  now?: () => number;
  router: { kind: 'browser' } | { kind: 'memory'; initialEntries: InitialEntry[] };
  timing?: Partial<typeof PAYMENT_TIMING>;
  devTools?: boolean;
  extraMiddleware?: Middleware[];
}): { store: AppStore; router: DataRouter; element: ReactElement } {
  const { ports, storage, now = Date.now, timing, devTools, extraMiddleware } = options;
  const store = makeStore({ ports, storage, now, timing, devTools, extraMiddleware });
  const router =
    options.router.kind === 'browser'
      ? createBrowserRouter(routes)
      : createMemoryRouter(routes, { initialEntries: options.router.initialEntries });

  const element = (
    <Provider store={store}>
      <PortsProvider ports={ports} now={now}>
        <RouterProvider router={router} />
      </PortsProvider>
    </Provider>
  );
  return { store, router, element };
}
