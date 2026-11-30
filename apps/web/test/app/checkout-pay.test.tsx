import { describe, expect, it, jest } from '@jest/globals';
import { screen, waitFor } from '@testing-library/react';

import { createFakeStoreApi, type FakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import { StoreApiError } from '../../src/ports/port.errors';
import { findCardData, makeActionRecorder, parsedStorage } from '../support/action-recorder';
import {
  CARD,
  fillCard,
  fillDelivery,
  reachSummary,
  seedCart,
  seedReadyCheckout,
} from '../support/app-checkout-flow';
import { GEISHA, PINK } from '../support/fake-store-harness';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;
const PAYMENT_PATH = /^\/pago\/[0-9a-f-]{36}$/;
const payButton = (total: string) =>
  screen.findByRole('button', { name: new RegExp(`^Pagar \\$\\s*${total}$`) });

/** Un doble que tarda en resolver el pago: así la persona llega a su página antes de que se apruebe. */
function fakeApi(storage: MemoryStorage, now: () => number = Date.now): FakeStoreApi {
  return createFakeStoreApi({ storage, latencyMs: 0, processingMs: 2_000, now });
}

jest.setTimeout(20_000);

describe('the summary screen', () => {
  it('the card number and CVC never reach an action, the state or the storage', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const recorder = makeActionRecorder();
    const { user, store } = renderApp({
      path: '/carrito',
      storage,
      storeApi,
      extraMiddleware: [recorder.middleware],
    });

    await reachSummary(user);
    await user.click(await payButton('147\\.900'));
    await waitFor(() => {
      expect(storeApi.transactions()).toHaveLength(1);
    });

    expect(recorder.actions.length).toBeGreaterThan(0);
    expect(recorder.actions.flatMap((action) => findCardData(action, CARD))).toEqual([]);
    expect(findCardData(store.getState(), CARD)).toEqual([]);
    expect(findCardData(parsedStorage(storage.dump()), CARD)).toEqual([]);
  });

  it('/pago/resumen with a cart but no card goes to /pago/datos', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { router } = renderApp({ path: '/pago/resumen', storage });

    await waitFor(() => {
      expect(pathname(router)).toBe('/pago/datos');
    });
    expect(await screen.findByRole('heading', { name: 'Tarjeta de crédito' })).toBeInTheDocument();
  });

  it('pays and lands on /pago/{id} with one transaction', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user, router } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);

    await user.click(await payButton('147\\.900'));

    await waitFor(() => {
      expect(pathname(router)).toMatch(PAYMENT_PATH);
    });
    expect(storeApi.transactions()).toHaveLength(1);
  });

  it('a double click on Pagar creates one transaction', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);

    await user.dblClick(await payButton('147\\.900'));

    await waitFor(() => {
      expect(storeApi.transactions()).toHaveLength(1);
    });
  });

  it("stock drops to 1 before paying: 'Ajustamos tu pedido: de Pink Bourbon solo queda 1 bolsa.' and 'Pagar $ 79.900'", async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user, store } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);

    storeApi.setStock(PINK, 1);
    await user.click(await payButton('147\\.900'));

    expect(
      await screen.findByText('Ajustamos tu pedido: de Pink Bourbon solo queda 1 bolsa.'),
    ).toBeInTheDocument();
    expect(await payButton('79\\.900')).toBeEnabled();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 1 }]);
    expect(storeApi.transactions()).toHaveLength(0);
  });

  it('a direct purchase that finds fewer bags than asked pays for what is left', async () => {
    const storage = memoryStorage();
    const storeApi = fakeApi(storage);
    const { user, store } = renderApp({ path: '/cafes/pink-bourbon-huila', storage, storeApi });
    await screen.findByRole('heading', { level: 1, name: 'Pink Bourbon' });
    for (let i = 0; i < 2; i += 1)
      await user.click(screen.getByRole('button', { name: 'Agregar una bolsa' }));
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
    const pay = await payButton('215\.900');

    storeApi.setStock(PINK, 2);
    await user.click(pay);

    expect(
      await screen.findByText('Ajustamos tu pedido: de Pink Bourbon solo quedan 2 bolsas.'),
    ).toBeInTheDocument();
    expect(await payButton('147\.900')).toBeEnabled();
    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: PINK, quantity: 2 });
    expect(store.getState().cart.lines).toEqual([]);
  });

  it('a lot that sells out leaves the order empty and goes back to the cart with the explanation', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now, { productId: GEISHA, quantity: 2 });
    const storeApi = fakeApi(storage, () => now);
    const { user, router } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });
    const pay = await payButton('203\\.900');

    storeApi.setStock(GEISHA, 0);
    await user.click(pay);

    await waitFor(() => {
      expect(pathname(router)).toBe('/carrito');
    });
    expect(await screen.findByText('Tu carrito está vacío.')).toBeInTheDocument();
    expect(screen.getByText('Ajustamos tu pedido: Geisha se agotó.')).toBeInTheDocument();
  });

  it('a price change shows the new total, and paying again uses a new key and succeeds', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user, router } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);
    const placeOrder = jest.spyOn(storeApi, 'placeOrder');

    storeApi.setPrice(PINK, 7_000_000);
    await user.click(await payButton('147\\.900'));

    expect(
      await screen.findByText(/El total cambió: ahora es \$\s*151\.900\. Revísalo y vuelve a pagar\./),
    ).toBeInTheDocument();
    await user.click(await payButton('151\\.900'));

    await waitFor(() => {
      expect(pathname(router)).toMatch(PAYMENT_PATH);
    });
    expect(placeOrder).toHaveBeenCalledTimes(2);
    expect(placeOrder.mock.calls[0]?.[1]).not.toBe(placeOrder.mock.calls[1]?.[1]);
    expect(storeApi.transactions()).toHaveLength(1);
    expect(storeApi.transactions()[0]?.totalInCents).toBe(15_190_000);
  });

  it('a failure after the backend created it: retrying reaches /pago/{id} with one transaction', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user, router } = renderApp({ path: '/carrito', storage, storeApi });
    await reachSummary(user);
    storeApi.failNext('placeOrderAfterCommit');

    await user.click(await payButton('147\\.900'));
    expect(
      await screen.findByText('No pudimos crear la transacción. Revisa la conexión e inténtalo de nuevo.'),
    ).toBeInTheDocument();
    await user.click(await payButton('147\\.900'));

    await waitFor(() => {
      expect(pathname(router)).toMatch(PAYMENT_PATH);
    });
    expect(storeApi.transactions()).toHaveLength(1);
  });

  it('the last 3 Geisha: a failure after commit, then a reload, lands on /pago/{id} with one transaction and no OUT_OF_STOCK', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now, { productId: GEISHA, quantity: 3 });
    const storeApi = fakeApi(storage, () => now);
    const first = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });
    storeApi.failNext('placeOrderAfterCommit');
    await first.user.click(await payButton('299\\.900'));
    expect(await screen.findByText(/No pudimos crear la transacción/)).toBeInTheDocument();
    expect(first.store.getState().checkout.attempt?.inFlight).toBe(true);
    first.unmount();

    const second = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

    await waitFor(() => {
      expect(pathname(second.router)).toMatch(PAYMENT_PATH);
    });
    expect(storeApi.transactions()).toHaveLength(1);
    expect(screen.queryByText(/se agotó|solo queda/)).not.toBeInTheDocument();
  });

  it('an expired card token sends the summary back to the card step', async () => {
    const storage = memoryStorage();
    const clock = { now: Date.now() };
    seedReadyCheckout(storage, clock.now);
    const { user, router, store } = renderApp({
      path: '/pago/resumen',
      storage,
      now: () => clock.now,
    });
    const button = await payButton('147\\.900');

    clock.now += 31 * 60_000;
    await user.click(button);

    await waitFor(() => {
      expect(pathname(router)).toBe('/pago/datos');
    });
    expect(await screen.findByLabelText('Número de la tarjeta')).toBeInTheDocument();
    expect(store.getState().checkout.card).toBeNull();
  });

  it.each([
    ['PRODUCT_NOT_FOUND', 404, 'Ajustamos tu pedido: uno de los cafés ya no está disponible.'],
    ['INVALID_ORDER', 400, 'Revisa tus datos de entrega e inténtalo de nuevo.'],
    ['IDEMPOTENCY_KEY_REUSED', 422, 'Algo falló con este intento de pago. Inténtalo de nuevo.'],
  ] as const)(
    'a %s answer while paying shows its own text and keeps no attempt',
    async (code, status, text) => {
      const storage = memoryStorage();
      const now = Date.now();
      seedReadyCheckout(storage, now);
      const real = fakeApi(storage, () => now);
      const storeApi: FakeStoreApi = {
        ...real,
        placeOrder: () => Promise.reject(new StoreApiError(code, status)),
      };
      const { user, store } = renderApp({ path: '/pago/resumen', storage, storeApi, now: () => now });

      await user.click(await payButton('147\.900'));

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(store.getState().checkout.attempt).toBeNull();
      expect(real.transactions()).toHaveLength(0);
    },
  );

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

  it('Editar datos goes back to the details with the card, the delivery and the contracts as they were', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router } = renderApp({ path: '/carrito', storage });
    await reachSummary(user);

    await user.click(screen.getByRole('button', { name: 'Editar datos' }));

    expect(pathname(router)).toBe('/pago/datos');
    expect(await screen.findByText('Visa terminada en 4242')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    expect(await screen.findByDisplayValue('Ana Gómez')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Acepto el reglamento de uso/ })).toBeChecked();
  });
});
