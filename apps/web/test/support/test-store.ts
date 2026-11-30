import { afterEach, beforeEach, expect, jest } from '@jest/globals';
import type { Middleware } from '@reduxjs/toolkit';

import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import { paymentForgotten } from '../../src/store/app.actions';
import { makeStore, type AppStore } from '../../src/store/make-store';
import type { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { makeStubPorts, type StubPorts } from './stub-ports';

export const TEST_NOW = 1_000_000;

const TEST_TIMING = { normalMs: 5, slowMs: 5, slowAfterMs: 50 };

const created: AppStore[] = [];

/** `makeStore` con puertos de mentira, almacenamiento en memoria, reloj fijo y sondeo de 5 ms. */
export function makeTestStore(
  options: {
    stub?: StubPorts;
    storage?: MemoryStorage;
    now?: () => number;
    timing?: Partial<typeof PAYMENT_TIMING>;
    extraMiddleware?: Middleware[];
  } = {},
) {
  const stub = options.stub ?? makeStubPorts();
  const { ports } = stub;
  const storage = options.storage ?? memoryStorage();
  const store = makeStore({
    ports,
    storage,
    now: options.now ?? (() => TEST_NOW),
    timing: { ...TEST_TIMING, ...options.timing },
    extraMiddleware: options.extraMiddleware,
  });
  created.push(store);
  return { store, stub, storage };
}

export type TestStore = AppStore;

let consoleError: jest.SpiedFunction<typeof console.error> | undefined;

/** Lo que se escribió con `console.error` durante la prueba en curso. */
export const loggedErrors = (): unknown[][] => consoleError?.mock.calls ?? [];

beforeEach(() => {
  consoleError = jest.spyOn(console, 'error');
});

afterEach(() => {
  const logged = loggedErrors();
  consoleError?.mockRestore();
  // Un vigilante que sigue sondeando no deja que la prueba termine limpia.
  for (const store of created.splice(0)) store.dispatch(paymentForgotten());
  expect(logged).toEqual([]);
});
