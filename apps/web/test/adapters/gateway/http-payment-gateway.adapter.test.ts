import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { createHttpPaymentGateway } from '../../../src/adapters/gateway/http-payment-gateway.adapter';
import { PUBLIC_SANDBOX_KEY_PREFIX } from '../../../src/config/web-config';
import type { CardForm } from '../../../src/domain/validation';
import { GatewayError } from '../../../src/ports/port.errors';
import { scriptedFetch, sentJson, type ScriptedResponse } from '../../support/scripted-fetch';

const BASE = 'https://sandbox.test/v1';
const KEY = `${PUBLIC_SANDBOX_KEY_PREFIX}not-a-real-key`;
const NOW = Date.parse('2026-11-27T15:00:00Z');
const MINUTE = 60_000;

const card: CardForm = {
  number: '4242 4242 4242 4242',
  holder: '  Ana Gómez ',
  expiry: '08/28',
  cvc: '123',
  installments: 3,
};

const merchantInfoWith = (
  acceptancePermalink = 'https://example.com/legal/reglamento-de-prueba.pdf',
  personalDataPermalink = 'https://example.com/legal/datos-personales-de-prueba.pdf',
) => ({
  data: {
    presigned_acceptance: {
      acceptance_token: 'fake-end-user-policy',
      permalink: acceptancePermalink,
      type: 'END_USER_POLICY',
    },
    presigned_personal_data_auth: {
      acceptance_token: 'fake-personal-data-auth',
      permalink: personalDataPermalink,
      type: 'PERSONAL_DATA_AUTH',
    },
  },
});

const merchantInfo = merchantInfoWith();

const tokenResponse = (data: Record<string, unknown> = {}) => ({
  status: 'CREATED',
  data: { id: 'tok_fake_abcd1234_4242', brand: 'VISA', last_four: '4242', ...data },
});

function setup(responses: readonly ScriptedResponse[], baseUrl = BASE) {
  const fetchFn = scriptedFetch(responses);
  const gateway = createHttpPaymentGateway({ baseUrl, publicKey: KEY, fetch: fetchFn, now: () => NOW });
  return { gateway, fetchFn };
}

function expectNoCardData(error: Error): void {
  const text = [error.message, error.stack ?? '', JSON.stringify(error)].join(' ');
  expect(text).not.toContain('4242424242424242');
  expect(text).not.toContain('4242 4242 4242 4242');
  expect(text).not.toContain('987');
  expect(error.cause).toBeUndefined();
}

async function failureOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof Error) return error;
    throw new TypeError('The promise rejected with something that is not an Error');
  }
  throw new Error('The promise was expected to reject');
}

afterEach(() => {
  jest.useRealTimers();
});

describe('getLegalTerms', () => {
  it('getLegalTerms sends x-merchant-public-key and maps both contracts', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }]);

    const terms = await gateway.getLegalTerms();

    expect(terms).toEqual({
      endUserPolicy: {
        token: 'fake-end-user-policy',
        permalink: 'https://example.com/legal/reglamento-de-prueba.pdf',
      },
      personalDataAuth: {
        token: 'fake-personal-data-auth',
        permalink: 'https://example.com/legal/datos-personales-de-prueba.pdf',
      },
    });
    const [call] = fetchFn.calls;
    expect(call?.url).toBe('https://sandbox.test/v1/merchants/info');
    expect(call?.init).toMatchObject({
      method: 'GET',
      headers: { 'x-merchant-public-key': KEY, Accept: 'application/json' },
    });
    expect(call?.init.body).toBeUndefined();
    expect(call?.url).not.toContain(KEY);
  });

  it('a javascript: permalink is invalid-response', async () => {
    const { gateway } = setup([{ json: merchantInfoWith('javascript:alert(1)') }]);

    const error = await failureOf(gateway.getLegalTerms());

    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({ reason: 'invalid-response' });
  });

  it('a permalink that is not https or a body without the contracts is invalid-response', async () => {
    const insecure = merchantInfoWith(undefined, 'http://example.com/legal.pdf');
    const { gateway } = setup([{ json: insecure }, { json: { data: {} } }, { json: { data: null } }]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'invalid-response' });
    }
  });

  it('a 4xx is rejected and a 5xx is network', async () => {
    const { gateway } = setup([
      { status: 401, json: { error: { type: 'INPUT_VALIDATION_ERROR' } } },
      { status: 503, json: { message: 'unavailable' } },
    ]);

    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'rejected' });
    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'network' });
  });
});

describe('tokenizeCard', () => {
  it('tokenizeCard posts digits, cvc, two-digit month and year and the trimmed holder with the Bearer key', async () => {
    const { gateway, fetchFn } = setup([{ status: 201, json: tokenResponse() }]);

    await gateway.tokenizeCard(card);

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('https://sandbox.test/v1/tokens/cards');
    expect(call?.init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    });
    expect(sentJson(call)).toEqual({
      number: '4242424242424242',
      cvc: '123',
      exp_month: '08',
      exp_year: '28',
      card_holder: 'Ana Gómez',
    });
  });

  it('maps id, brand and last_four, holder in uppercase', async () => {
    const { gateway } = setup([{ status: 201, json: tokenResponse() }]);

    expect(await gateway.tokenizeCard(card)).toEqual({
      token: 'tok_fake_abcd1234_4242',
      brand: 'VISA',
      last4: '4242',
      holder: 'ANA GÓMEZ',
      installments: 3,
      expiresAt: NOW + 30 * MINUTE,
    });
  });

  it('reads the brand of the gateway, and the number when the gateway names another brand', async () => {
    const { gateway } = setup([
      { status: 201, json: tokenResponse({ brand: 'MASTERCARD', last_four: '4444' }) },
      { status: 201, json: tokenResponse({ brand: 'AMEX' }) },
      { status: 201, json: tokenResponse({ brand: undefined }) },
    ]);

    expect((await gateway.tokenizeCard(card)).brand).toBe('MASTERCARD');
    expect((await gateway.tokenizeCard(card)).brand).toBe('VISA');
    expect((await gateway.tokenizeCard({ ...card, number: '5555 5555 5555 4444' })).brand).toBe('MASTERCARD');
  });

  it('expiresAt is the earlier of expires_at minus one minute and 30 minutes', async () => {
    const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
    const { gateway } = setup([
      { status: 201, json: tokenResponse({ expires_at: at(10 * MINUTE) }) },
      { status: 201, json: tokenResponse({ expires_at: at(2 * 60 * MINUTE) }) },
      { status: 201, json: tokenResponse({ expires_at: at(31 * MINUTE) }) },
      { status: 201, json: tokenResponse() },
    ]);

    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 9 * MINUTE);
    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 30 * MINUTE);
    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 30 * MINUTE);
    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 30 * MINUTE);
  });

  it('a body without an id or with a bad expires_at is invalid-response', async () => {
    const { gateway } = setup([
      { status: 201, json: { data: { brand: 'VISA', last_four: '4242' } } },
      { status: 201, json: tokenResponse({ expires_at: 'tomorrow' }) },
      { status: 201, json: {} },
    ]);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'invalid-response' });
    }
  });

  it('does not call the gateway with an expiry that is not MM/AA', async () => {
    const { gateway, fetchFn } = setup([]);

    await expect(gateway.tokenizeCard({ ...card, expiry: '13/28' })).rejects.toMatchObject({
      reason: 'rejected',
    });
    expect(fetchFn.calls).toEqual([]);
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

describe('the base URL', () => {
  it('the gateway adapter calls {base}/merchants/info and {base}/tokens/cards on a base that already has /v1', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }, { status: 201, json: tokenResponse() }]);

    await gateway.getLegalTerms();
    await gateway.tokenizeCard(card);

    expect(fetchFn.calls.map((call) => call.url)).toEqual([
      'https://sandbox.test/v1/merchants/info',
      'https://sandbox.test/v1/tokens/cards',
    ]);
  });

  it('strips a trailing slash from the base', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }], 'https://sandbox.test/v1/');

    await gateway.getLegalTerms();

    expect(fetchFn.calls[0]?.url).toBe('https://sandbox.test/v1/merchants/info');
  });
});
