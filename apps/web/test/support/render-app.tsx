import { afterEach } from '@jest/globals';
import type { Middleware } from '@reduxjs/toolkit';
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { createApp } from '../../src/app/create-app';
import { createFakePaymentGateway } from '../../src/adapters/fake/fake-payment-gateway.adapter';
import { createFakeStoreApi, type FakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import type { PaymentGateway } from '../../src/ports/payment-gateway.port';
import type { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { paymentForgotten } from '../../src/store/app.actions';
import type { AppStore } from '../../src/store/make-store';

const TEST_TIMING = { normalMs: 5, slowMs: 5, slowAfterMs: 50 };

const created: AppStore[] = [];

afterEach(() => {
  cleanup();
  // Un vigilante que sigue sondeando no deja que la prueba termine limpia.
  for (const store of created.splice(0)) store.dispatch(paymentForgotten());
});

interface RenderAppOptions {
  path?: string;
  /** Página de fondo de un overlay, como la que guarda `location.state`. */
  background?: string;
  storage?: MemoryStorage;
  storeApi?: FakeStoreApi;
  paymentGateway?: PaymentGateway;
  now?: () => number;
  timing?: Partial<typeof PAYMENT_TIMING>;
  extraMiddleware?: Middleware[];
}

/** Monta la app entera con los dobles sin latencia, un router en memoria y un sondeo de 5 ms. */
export function renderApp(options: RenderAppOptions = {}) {
  const storage = options.storage ?? memoryStorage();
  const now = options.now ?? Date.now;
  const storeApi = options.storeApi ?? createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now });
  const paymentGateway = options.paymentGateway ?? createFakePaymentGateway({ latencyMs: 0, now });
  const entry = {
    pathname: options.path ?? '/',
    ...(options.background ? { state: { background: { pathname: options.background } } } : {}),
  };

  const { store, router, element } = createApp({
    ports: { storeApi, paymentGateway },
    storage,
    now,
    router: { kind: 'memory', initialEntries: [entry] },
    timing: { ...TEST_TIMING, ...options.timing },
    extraMiddleware: options.extraMiddleware,
  });
  created.push(store);

  const user = userEvent.setup({ delay: null });
  const { unmount } = render(element);
  return { store, router, storage, storeApi, user, unmount };
}
