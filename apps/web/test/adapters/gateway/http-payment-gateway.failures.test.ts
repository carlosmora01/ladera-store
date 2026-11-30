import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { createHttpPaymentGateway } from '../../../src/adapters/gateway/http-payment-gateway.adapter';
import { GatewayError } from '../../../src/ports/port.errors';
import { failureOf } from '../../support/failure-of';
import { BASE, KEY, card, expectNoCardData, setup } from '../../support/gateway-views';
import { scriptedFetch } from '../../support/scripted-fetch';

afterEach(() => {
  jest.useRealTimers();
});

describe('the status decides before the body is read', () => {
  const html = '<!doctype html><html><body>Gateway</body></html>';

  it('a 401, 403 or 429 with an empty or HTML body is rejected', async () => {
    const { gateway } = setup([
      { status: 401 },
      { status: 403, text: html, headers: { 'content-type': 'text/html' } },
      { status: 429, text: '' },
      { status: 422, text: 'not json' },
    ]);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'rejected' });
    }
  });

  it('a 5xx with an empty or HTML body is network', async () => {
    const { gateway } = setup([
      { status: 502, text: html, headers: { 'content-type': 'text/html' } },
      { status: 503 },
      { status: 500, text: 'oops' },
    ]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'network' });
    }
  });

  it('a 2xx with an empty or HTML body is invalid-response', async () => {
    const { gateway } = setup([{ status: 200, text: html }, { status: 204 }]);

    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
  });

  it('a 3xx is invalid-response', async () => {
    const { gateway } = setup([{ status: 302, headers: { location: 'https://example.com' } }]);

    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
  });
});

describe('which field the gateway rejected', () => {
  const rejection = (messages: Record<string, string[]>) => ({
    status: 422,
    json: { error: { type: 'INPUT_VALIDATION_ERROR', messages } },
  });

  const fieldOf = (error: Error) => (error instanceof GatewayError ? error.field : 'not a GatewayError');

  it('maps number, cvc, expiry and holder to the field of the form', async () => {
    const { gateway } = setup([
      rejection({ number: ['El número es inválido'] }),
      rejection({ cvc: ['El CVC es inválido'] }),
      rejection({ exp_year: ['El año es inválido'] }),
      rejection({ exp_month: ['El mes es inválido'] }),
      rejection({ card_holder: ['El titular es muy corto'] }),
    ]);

    const fields: unknown[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const error = await failureOf(gateway.tokenizeCard(card));
      expect(error).toMatchObject({ reason: 'rejected' });
      fields.push(fieldOf(error));
    }

    expect(fields).toEqual(['number', 'cvc', 'expiry', 'expiry', 'holder']);
  });

  it('reports the first field of the form when several fail', async () => {
    const { gateway } = setup([
      rejection({ card_holder: ['corto'], cvc: ['mal'], number: ['mal'], exp_month: ['mal'] }),
    ]);

    expect(fieldOf(await failureOf(gateway.tokenizeCard(card)))).toBe('number');
  });

  it('has no field when the body does not say which one failed', async () => {
    const { gateway } = setup([
      rejection({ something_else: ['x'] }),
      rejection({}),
      { status: 422, json: { error: { type: 'LEGAL_ID_ERROR' } } },
      { status: 422, text: '<html></html>' },
      { status: 401 },
    ]);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const error = await failureOf(gateway.tokenizeCard(card));
      expect(error).toMatchObject({ reason: 'rejected' });
      expect(fieldOf(error)).toBeUndefined();
    }
  });

  it('never repeats what the gateway wrote or the card data', async () => {
    const { gateway } = setup([rejection({ number: ['La tarjeta 4242424242424242 no es válida, cvc 987'] })]);

    const error = await failureOf(gateway.tokenizeCard({ ...card, cvc: '987' }));

    const text = [error.message, JSON.stringify(error)].join(' ');
    expect(text).not.toContain('no es válida');
    expect(text).not.toContain('4242424242424242');
    expect(text).not.toContain('987');
    expect(error.cause).toBeUndefined();
  });
});

describe('failures', () => {
  it('422 is GatewayError rejected', async () => {
    const { gateway } = setup([
      { status: 422, json: { error: { type: 'INPUT_VALIDATION_ERROR', messages: { number: ['invalid'] } } } },
    ]);

    const error = await failureOf(gateway.tokenizeCard(card));

    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({ reason: 'rejected' });
  });

  it('a network failure is network', async () => {
    const { gateway } = setup([{ fails: new TypeError('Failed to fetch') }]);

    await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'network' });
  });

  it('a 5xx is network and an HTML body is invalid-response', async () => {
    const { gateway } = setup([
      { status: 500, json: { error: 'boom' } },
      { status: 200, text: '<html></html>', headers: { 'content-type': 'text/html' } },
    ]);

    await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'network' });
    await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'invalid-response' });
  });

  it('it aborts after 10 s as timeout', async () => {
    jest.useFakeTimers();
    const { gateway, fetchFn } = setup([{ hangs: true }]);

    const pending = failureOf(gateway.tokenizeCard(card));
    await jest.advanceTimersByTimeAsync(9_999);
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    const error = await pending;
    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({ reason: 'timeout' });
  });

  it('takes the timeout from the options', async () => {
    jest.useFakeTimers();
    const fetchFn = scriptedFetch([{ hangs: true }]);
    const gateway = createHttpPaymentGateway({
      baseUrl: BASE,
      publicKey: KEY,
      fetch: fetchFn,
      timeoutMs: 2_000,
    });

    const pending = failureOf(gateway.getLegalTerms());
    await jest.advanceTimersByTimeAsync(2_000);

    expect(await pending).toMatchObject({ reason: 'timeout' });
  });

  it('never puts the card number or CVC in an error', async () => {
    const { gateway } = setup([
      { status: 422, json: { error: { messages: { number: ['4242424242424242 is invalid'] } } } },
      { fails: new TypeError('Failed to fetch 4242424242424242') },
      { status: 500, json: { number: '4242424242424242', cvc: '987' } },
      { status: 200, text: '4242424242424242 987' },
    ]);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      expectNoCardData(await failureOf(gateway.tokenizeCard({ ...card, cvc: '987' })));
    }
  });

  it('never puts the card number or CVC in a timeout error', async () => {
    jest.useFakeTimers();
    const { gateway } = setup([{ hangs: true }]);

    const pending = failureOf(gateway.tokenizeCard({ ...card, cvc: '987' }));
    await jest.advanceTimersByTimeAsync(10_000);

    expectNoCardData(await pending);
  });
});

describe('a signal from the caller', () => {
  it('aborts the request of getLegalTerms and of tokenizeCard', async () => {
    const calls = [
      (gateway: ReturnType<typeof setup>['gateway'], signal: AbortSignal) => gateway.getLegalTerms(signal),
      (gateway: ReturnType<typeof setup>['gateway'], signal: AbortSignal) =>
        gateway.tokenizeCard(card, signal),
    ];

    for (const call of calls) {
      const { gateway, fetchFn } = setup([{ hangs: true }]);
      const controller = new AbortController();
      const pending = failureOf(call(gateway, controller.signal));

      controller.abort();

      expect(await pending).toMatchObject({ reason: 'network' });
      expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(true);
    }
  });
});
