import { describe, expect, it, jest } from '@jest/globals';
import { screen, waitFor } from '@testing-library/react';

import { createFakePaymentGateway } from '../../src/adapters/fake/fake-payment-gateway.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { DELIVERY_KEY } from '../../src/store/persistence';
import { DELIVERY, fillCard, reachSummary, seedCart, seedReadyCheckout } from '../support/app-checkout-flow';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;

jest.setTimeout(60_000);

describe('the details screen', () => {
  it('a direct purchase opens the details over Geisha and closing returns to Geisha', async () => {
    const { user, router, store } = renderApp({ path: '/cafes/geisha-narino' });
    await screen.findByRole('heading', { level: 1, name: 'Geisha' });

    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    expect(pathname(router)).toBe('/pago/datos');
    expect(store.getState().checkout.source).toEqual({
      type: 'direct',
      productId: 'geisha-narino',
      quantity: 1,
    });
    expect(await screen.findByText('Geisha, 1 bolsa')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Geisha' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar y volver al café' }));

    expect(pathname(router)).toBe('/cafes/geisha-narino');
    await waitFor(() => {
      expect(store.getState().checkout.source).toEqual({ type: 'cart' });
    });
  });

  it('Escape in the details goes back to /carrito', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router } = renderApp({ path: '/carrito', storage });
    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await screen.findByRole('heading', { name: 'Tarjeta de crédito' });

    await user.keyboard('{Escape}');

    expect(pathname(router)).toBe('/carrito');
    expect(await screen.findByRole('heading', { name: 'Tu carrito' })).toBeInTheDocument();
  });

  it('4242 and a valid delivery reach /pago/resumen with Pagar $ 147.900 from the quote', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router, store } = renderApp({ path: '/carrito', storage });

    await reachSummary(user);

    expect(pathname(router)).toBe('/pago/resumen');
    expect(await screen.findByRole('button', { name: /^Pagar \$\s*147\.900$/ })).toBeEnabled();
    expect(store.getState().checkout.card?.last4).toBe('4242');
    expect(store.getState().checkout.delivery?.city).toBe('Medellín');
  });

  it('says the card could not be verified when the gateway fails', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const paymentGateway = createFakePaymentGateway({ latencyMs: 0 });
    paymentGateway.failNext('tokenizeCard');
    const { user } = renderApp({ path: '/carrito', storage, paymentGateway });
    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos verificar la tarjeta.');
  });

  it('shows the recovered checkout with its saved card and a notice', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedReadyCheckout(storage, now);
    renderApp({ path: '/pago/datos', storage, now: () => now });

    expect(
      await screen.findByText('Recuperamos tu pedido. Revisa los datos y sigue donde ibas.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Visa terminada en 4242')).toBeInTheDocument();
  });

  it('remembered delivery fills the next checkout, and Olvidarlos removes it from storage', async () => {
    const storage = memoryStorage();
    const now = Date.now();
    seedCart(storage, now);
    storage.set(DELIVERY_KEY, JSON.stringify(DELIVERY));
    const { user } = renderApp({ path: '/carrito', storage, now: () => now });

    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));

    expect(await screen.findByDisplayValue('Ana Gómez')).toBeInTheDocument();
    expect(screen.getByText(/Usamos los datos que guardaste en este dispositivo\./)).toBeInTheDocument();
    expect(storage.get(DELIVERY_KEY)).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Olvidarlos' }));

    expect(storage.get(DELIVERY_KEY)).toBeNull();
    expect(screen.getByLabelText('Nombre y apellido')).toHaveValue('');
  });

  it('keeps the delivery for the next checkout only when asked', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user } = renderApp({ path: '/carrito', storage });

    await reachSummary(user, { remember: true });

    expect(JSON.parse(storage.get(DELIVERY_KEY) ?? 'null')).toMatchObject({
      fullName: 'Ana Gómez',
      city: 'Medellín',
    });
  });
});
