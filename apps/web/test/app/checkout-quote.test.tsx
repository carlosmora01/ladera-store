import { describe, expect, it, jest } from '@jest/globals';
import { screen } from '@testing-library/react';

import { createFakeStoreApi, type FakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import { StoreApiError } from '../../src/ports/port.errors';
import { seedReadyCheckout } from '../support/app-checkout-flow';
import { PINK } from '../support/fake-store-harness';
import { renderApp } from '../support/render-app';

jest.setTimeout(60_000);

const payButton = (total: string) =>
  screen.findByRole('button', { name: new RegExp(`^Pagar \\$\\s*${total}$`) });

const fakeApi = (storage: MemoryStorage, now: () => number): FakeStoreApi =>
  createFakeStoreApi({ storage, latencyMs: 0, processingMs: 2_000, now });

describe('the quote of the summary', () => {
  it('a quote the backend rejects for stock adjusts the order and quotes again', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now);
    const real = fakeApi(storage, () => now);
    let rejected = false;
    const storeApi: FakeStoreApi = {
      ...real,
      quoteOrder: async (...args: Parameters<FakeStoreApi['quoteOrder']>) => {
        if (!rejected) {
          rejected = true;
          throw new StoreApiError('OUT_OF_STOCK', 409, { shortages: [{ productId: PINK, available: 1 }] });
        }
        return real.quoteOrder(...args);
      },
    };
    const { store } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

    expect(
      await screen.findByText('Ajustamos tu pedido: de Pink Bourbon solo queda 1 bolsa.'),
    ).toBeInTheDocument();
    expect(await payButton('79\\.900')).toBeEnabled();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    expect(screen.queryByText('No pudimos calcular el total.')).not.toBeInTheDocument();
  });

  it('a quote that fails offers Reintentar and recovers', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now);
    const storeApi = fakeApi(storage, () => now);
    storeApi.failNext('quoteOrder');
    const { user } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

    expect(await screen.findByText('No pudimos calcular el total.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await payButton('147\\.900')).toBeEnabled();
  });

  it('a coffee that no longer exists explains it and Reintentar quotes again', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now);
    const real = fakeApi(storage, () => now);
    let failed = false;
    const storeApi: FakeStoreApi = {
      ...real,
      quoteOrder: async (...args: Parameters<FakeStoreApi['quoteOrder']>) => {
        if (!failed) {
          failed = true;
          throw new StoreApiError('PRODUCT_NOT_FOUND', 404);
        }
        return real.quoteOrder(...args);
      },
    };
    const { user } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

    expect(
      await screen.findByText('Ajustamos tu pedido: uno de los cafés ya no está disponible.'),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await payButton('147\\.900')).toBeEnabled();
  });
});
