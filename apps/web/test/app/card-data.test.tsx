import { describe, expect, it } from '@jest/globals';
import { screen, waitFor } from '@testing-library/react';

import { createFakeStoreApi } from '../../src/adapters/fake/fake-store-api.adapter';
import type { FetchLike } from '../../src/adapters/http/fetch-json';
import { createHttpPaymentGateway } from '../../src/adapters/gateway/http-payment-gateway.adapter';
import { memoryStorage } from '../../src/adapters/storage/memory.storage';
import { findCardData, makeActionRecorder, parsedStorage } from '../support/action-recorder';
import { CARD, fillCard, reachSummary, seedCart } from '../support/app-checkout-flow';
import { BASE, KEY, merchantInfo, tokenResponse } from '../support/gateway-views';
import { renderApp } from '../support/render-app';
import { sentJson } from '../support/scripted-fetch';

const REJECTED_NUMBER = '5555555555554444';
const GATEWAY_TEXT = 'El número de tarjeta no es válido, pruébalo con otra.';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** La pasarela real contestando por URL: rechaza el número `REJECTED_NUMBER` con un 422 sobre `number`. */
const gatewayFetch: FetchLike = (url, init) => {
  if (url.endsWith('/merchants/info')) return Promise.resolve(json(200, merchantInfo));
  const sent = sentJson({ url, init });
  const number = typeof sent === 'object' && sent !== null && 'number' in sent ? sent.number : null;
  if (number === REJECTED_NUMBER) {
    return Promise.resolve(
      json(422, {
        error: { type: 'INPUT_VALIDATION_ERROR', messages: { number: [GATEWAY_TEXT] } },
      }),
    );
  }
  return Promise.resolve(json(201, tokenResponse()));
};

describe('the card data', () => {
  it('the card number and CVC never appear in any action, the state, the storage or a URL of the history', async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const storeApi = createFakeStoreApi({ storage, latencyMs: 0, processingMs: 2_000 });
    const recorder = makeActionRecorder();
    const { user, router, store } = renderApp({
      path: '/carrito',
      storage,
      storeApi,
      extraMiddleware: [recorder.middleware],
    });
    const visited: unknown[] = [];
    router.subscribe((state) => {
      visited.push(state.location);
    });

    await reachSummary(user);
    expect(screen.queryByDisplayValue(CARD.number)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(CARD.cvc)).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Pagar \$/ }));
    await screen.findByRole('heading', { name: 'Pago aprobado' });

    expect(visited.length).toBeGreaterThan(2);
    expect(recorder.actions.length).toBeGreaterThan(0);
    expect(recorder.actions.flatMap((action) => findCardData(action, CARD))).toEqual([]);
    expect(findCardData(store.getState(), CARD)).toEqual([]);
    expect(findCardData(parsedStorage(storage.dump()), CARD)).toEqual([]);
    expect(findCardData(visited, CARD)).toEqual([]);
    expect(document.body.textContent).not.toContain(CARD.number);
  });

  it("a gateway 422 on the number marks that field with 'Esta tarjeta no se puede usar.' and keeps nothing", async () => {
    const storage = memoryStorage();
    seedCart(storage, Date.now());
    const paymentGateway = createHttpPaymentGateway({ baseUrl: BASE, publicKey: KEY, fetch: gatewayFetch });
    const { user, store } = renderApp({ path: '/carrito', storage, paymentGateway });
    await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));

    await fillCard(user, REJECTED_NUMBER);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));

    expect(await screen.findByText('Esta tarjeta no se puede usar.')).toBeInTheDocument();
    const number = screen.getByLabelText('Número de la tarjeta');
    expect(number).toHaveAttribute('aria-invalid', 'true');
    expect(number).toHaveFocus();
    expect(screen.queryByText(GATEWAY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(/No pudimos verificar la tarjeta/)).not.toBeInTheDocument();
    expect(store.getState().checkout.card).toBeNull();
    const rejected = { number: REJECTED_NUMBER, cvc: CARD.cvc };
    expect(findCardData(parsedStorage(storage.dump()), rejected)).toEqual([]);

    await user.clear(number);
    await user.click(number);
    await user.paste(CARD.number);
    await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Datos de entrega' })).toBeInTheDocument();
    });
  });
});
