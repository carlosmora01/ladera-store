import { describe, expect, it } from '@jest/globals';
import { screen, waitFor, within } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { seedApprovedPurchase, seedPendingPayment } from '../support/progress-seeds';
import { renderApp } from '../support/render-app';

const cardNamed = async (name: string) => {
  const heading = await screen.findByRole('heading', { level: 3, name });
  const card = heading.closest('article');
  if (!card) throw new Error(`No card for ${name}`);
  return card;
};

describe('the catalog screen', () => {
  it('shows six coffees with Agotado on Caturra Natural and Últimas 3 on Geisha', async () => {
    renderApp();

    await cardNamed('Geisha');
    const names = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
    expect(names).toHaveLength(6);
    expect((await cardNamed('Caturra Natural')).querySelector('.badge')).toHaveTextContent('Agotado');
    expect((await cardNamed('Geisha')).querySelector('.badge')).toHaveTextContent('Últimas 3');
  });

  it('a click on Geisha opens /cafes/geisha-narino', async () => {
    const { user, router } = renderApp();

    await user.click(within(await cardNamed('Geisha')).getByRole('button', { name: 'Geisha' }));

    expect(router.state.location.pathname).toBe('/cafes/geisha-narino');
    expect(await screen.findByRole('heading', { level: 1, name: 'Geisha' })).toBeInTheDocument();
  });

  it('quick add puts one bag in the cart and the header counts it', async () => {
    const { user, store } = renderApp();
    await cardNamed('Pink Bourbon');

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa de Pink Bourbon al carrito' }));

    expect(store.getState().cart.lines).toEqual([{ productId: 'pink-bourbon-huila', quantity: 1 }]);
    expect(screen.getByRole('button', { name: 'Abrir el carrito, 1 bolsa' })).toBeInTheDocument();
    expect(screen.getByText('Agregaste 1 bolsa de Pink Bourbon.')).toBeInTheDocument();
  });

  it('a failed catalog shows Reintentar and loads it', async () => {
    const storage = memoryStorage();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
    storeApi.failNext('listProducts');
    const { user } = renderApp({ storage, storeApi });

    expect(await screen.findByText('No pudimos cargar los cafés.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await cardNamed('Geisha')).toBeInTheDocument();
  });

  it('a saved lastPurchase shows the notice, and dismissing it clears the state', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedApprovedPurchase(storage, now, { toastPending: false });
    const { user, store } = renderApp({ storage, now: () => now });

    expect(await screen.findByText(/Compraste 2 bolsas de Pink Bourbon\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));

    expect(screen.queryByText(/Compraste 2 bolsas/)).not.toBeInTheDocument();
    expect(store.getState().payment.lastPurchase).toBeNull();
  });

  it('Ver pedido on the notice opens Mi pedido with that purchase', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedApprovedPurchase(storage, now, { toastPending: false });
    const { user, router, store } = renderApp({ storage, now: () => now });

    await user.click(await screen.findByRole('button', { name: 'Ver pedido' }));

    expect(router.state.location.pathname).toBe('/pedido');
    expect(store.getState().order.query).toEqual({ reference: 'LAD-7K2Q9DXM4P', email: 'ana@example.com' });
  });

  it('with a saved pending payment the header marks Mi pedido', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, now: () => now });
    await seedPendingPayment(storeApi, storage, now);
    renderApp({ storage, storeApi, now: () => now });

    const order = await screen.findByRole('button', { name: /Mi pedido/ });
    expect(order).toHaveAttribute('title', 'Tienes un pago en proceso');
  });
});

describe('the product screen', () => {
  it('adding 5 leaves 3 and says Ya tienes el máximo en el carrito', async () => {
    const { user } = renderApp({ path: '/cafes/geisha-narino' });
    await screen.findByRole('heading', { level: 1, name: 'Geisha' });

    for (let i = 0; i < 5; i += 1)
      await user.click(screen.getByRole('button', { name: 'Agregar una bolsa' }));
    await user.click(screen.getByRole('button', { name: 'Agregar al carrito' }));

    expect(screen.getByRole('button', { name: 'Abrir el carrito, 3 bolsas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ya tienes el máximo en el carrito' })).toBeDisabled();
  });

  it('an unknown coffee says Ese café no existe', async () => {
    const { user, router } = renderApp({ path: '/cafes/no-existe' });

    expect(await screen.findByRole('heading', { name: 'Ese café no existe' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver los cafés' }));
    expect(router.state.location.pathname).toBe('/');
  });

  it('says it could not load the coffees and retries', async () => {
    const storage = memoryStorage();
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0 });
    storeApi.failNext('listProducts');
    const { user } = renderApp({ path: '/cafes/geisha-narino', storage, storeApi });

    expect(await screen.findByRole('heading', { name: 'No pudimos cargar los cafés.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Geisha' })).toBeInTheDocument();
  });

  it('goes back to the catalog and opens another lot', async () => {
    const { user, router } = renderApp({ path: '/cafes/geisha-narino' });
    await screen.findByRole('heading', { level: 1, name: 'Geisha' });

    await user.click(screen.getByRole('button', { name: 'Sidra' }));
    expect(router.state.location.pathname).toBe('/cafes/sidra-antioquia');

    await user.click(screen.getByRole('button', { name: /^Cafés$/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
  });
});

describe('any other route', () => {
  it('/otra/ruta shows the 404', async () => {
    const { user, router } = renderApp({ path: '/otra/ruta' });

    expect(await screen.findByRole('heading', { name: 'No encontramos esa página.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver los cafés' }));
    expect(router.state.location.pathname).toBe('/');
  });
});
