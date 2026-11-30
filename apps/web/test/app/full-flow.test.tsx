import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, screen, waitFor } from '@testing-library/react';

import { createFakePaymentGateway } from '../../src/adapters/fake/fake-payment-gateway.adapter';
import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import { memoryStorage, type MemoryStorage } from '../../src/adapters/storage/memory.storage';
import type { PaymentGateway } from '../../src/ports/payment-gateway.port';
import { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { fillCard, fillDelivery, reachSummary, seedCart } from '../support/app-checkout-flow';
import { GEISHA, PINK } from '../support/fake-store-harness';
import { money } from '../support/money-text';
import { renderApp } from '../support/render-app';

const pathname = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;
const PAYMENT_PATH = /^\/pago\/[0-9a-f-]{36}$/;
const payButton = () => screen.findByRole('button', { name: /^Pagar \$/ });
const SLOW_CARD = '4000000000000002';

// Un doble que tarda en resolver: así la persona llega a su página antes de que se apruebe.
const fakeApi = (storage: MemoryStorage) =>
  createFakeStoreApi({ storage, latencyMs: 0, processingMs: 2_000 });

/** Una pasarela que da contratos nuevos en cada consulta, como la real. */
function freshTermsGateway(): PaymentGateway & { issued: () => number } {
  const base = createFakePaymentGateway({ latencyMs: 0 });
  let issued = 0;
  return {
    ...base,
    issued: () => issued,
    async getLegalTerms(signal) {
      const terms = await base.getLegalTerms(signal);
      issued += 1;
      return {
        endUserPolicy: { ...terms.endUserPolicy, token: `policy-${issued}` },
        personalDataAuth: { ...terms.personalDataAuth, token: `data-${issued}` },
      };
    },
  };
}

afterEach(() => {
  jest.useRealTimers();
});

describe('a purchase from start to end', () => {
  it('the five steps: product, card and delivery, summary, approved, product with the stock updated', async () => {
    const storage = memoryStorage();
    const { user, router } = renderApp({ path: `/cafes/${PINK}`, storage, storeApi: fakeApi(storage) });
    expect(await screen.findByText('Quedan 24 bolsas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Agregar una bolsa' }));
    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await screen.findByRole('heading', { name: 'Datos de entrega' });
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
    await screen.findByRole('heading', { name: 'Revisa tu pedido' });
    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(pathname(router)).toMatch(PAYMENT_PATH);
    expect(screen.getByText('Bolsas').nextElementSibling).toHaveTextContent('2');

    await user.click(screen.getByRole('button', { name: 'Volver a Pink Bourbon' }));
    expect(pathname(router)).toBe(`/cafes/${PINK}`);
    expect(await screen.findByText('Quedan 22 bolsas')).toBeInTheDocument();
  });

  it('declined with 4111, retried with 4242: one approved transaction, two different acceptance tokens, the cart emptied', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const placeOrder = jest.spyOn(storeApi, 'placeOrder');
    const gateway = freshTermsGateway();
    const { user, router, store } = renderApp({
      path: '/carrito',
      storage,
      storeApi,
      paymentGateway: gateway,
    });
    await reachSummary(user, { card: '4111111111111111' });
    await user.click(await payButton());
    expect(await screen.findByRole('heading', { name: 'Pago rechazado' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);

    await user.click(screen.getByRole('button', { name: 'Intentar con otra tarjeta' }));
    await screen.findByLabelText('Número de la tarjeta');
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    expect(await screen.findByDisplayValue('Ana Gómez')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Acepto el reglamento de uso/ }));
    await user.click(
      screen.getByRole('checkbox', { name: /Autorizo el tratamiento de mis datos personales/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
    await screen.findByRole('heading', { name: 'Revisa tu pedido' });
    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(pathname(router)).toMatch(PAYMENT_PATH);
    const statuses = storeApi.transactions().map((transaction) => transaction.status);
    expect(statuses).toEqual(['DECLINED', 'APPROVED']);
    expect(store.getState().cart.lines).toEqual([]);
    const tokens = placeOrder.mock.calls.map(([request]) => request.payment.acceptanceToken);
    expect(tokens).toHaveLength(2);
    expect(new Set(tokens).size).toBe(2);
    expect(gateway.issued()).toBeGreaterThanOrEqual(2);
    const stock = (await storeApi.listProducts()).find((product) => product.id === PINK)?.stock;
    expect(stock).toBe(22);
  });

  it('a direct purchase leaves the cart as it was', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = fakeApi(storage);
    const { user, store } = renderApp({ path: `/cafes/${GEISHA}`, storage, storeApi });
    await screen.findByRole('heading', { level: 1, name: 'Geisha' });

    await user.click(screen.getByRole('button', { name: 'Pagar con tarjeta de crédito' }));
    await fillCard(user);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
    await screen.findByRole('heading', { name: 'Datos de entrega' });
    await fillDelivery(user);
    await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
    await screen.findByRole('heading', { name: 'Revisa tu pedido' });
    await user.click(await payButton());

    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([{ productId: PINK, quantity: 2 }]);
    expect(store.getState().checkout.source).toEqual({ type: 'cart' });
    expect(
      storeApi.transactions().flatMap((transaction) => transaction.lines.map((line) => line.productId)),
    ).toEqual([GEISHA]);
  });

  it('a purchase can be found in Mi pedido with its reference and email', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const { user, router, store } = renderApp({ path: '/carrito', storage, storeApi: fakeApi(storage) });
    await reachSummary(user);
    await user.click(await payButton());
    await screen.findByRole('heading', { name: 'Pago aprobado' });
    const reference = store.getState().payment.lastSettled?.reference ?? '';
    await user.click(screen.getByRole('button', { name: 'Volver a la tienda' }));

    await user.click(await screen.findByRole('button', { name: /Mi pedido/ }));
    expect(pathname(router)).toBe('/pedido');
    await user.type(screen.getByLabelText('Referencia'), reference);
    await user.type(screen.getByLabelText('Correo de la compra'), 'ana@correo.com');
    await user.click(screen.getByRole('button', { name: 'Consultar' }));

    expect(await screen.findByText('Pago aprobado', { selector: 'header span' })).toBeInTheDocument();
    expect(screen.getByText(reference)).toBeInTheDocument();
    expect(screen.getByText(money('147.900'), { selector: 'strong, span, dd, p' })).toBeInTheDocument();
  });
});

describe('the slow card', () => {
  it('shows the slow exits after 15 s and approves at 45 s', async () => {
    jest.useFakeTimers();
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 0, slowProcessingMs: 45_000 });
    const { user, router } = renderApp({
      path: '/carrito',
      storage,
      storeApi,
      timing: { normalMs: 1_000, slowMs: 1_000 },
    });
    await reachSummary(user, { card: SLOW_CARD });
    await user.click(await payButton());
    await waitFor(() => {
      expect(pathname(router)).toMatch(PAYMENT_PATH);
    });
    expect(await screen.findByRole('heading', { name: 'Procesando tu pago' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver el estado en Mi pedido' })).not.toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(PAYMENT_TIMING.slowAfterMs);
    });
    expect(await screen.findByRole('heading', { name: 'Tu pago sigue en proceso' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver el estado en Mi pedido' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver a la tienda' })).toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(31_000);
    });
    expect(await screen.findByRole('heading', { name: 'Pago aprobado' })).toBeInTheDocument();
  });
});
