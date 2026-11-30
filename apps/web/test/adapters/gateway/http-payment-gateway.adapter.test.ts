import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { GatewayError } from '../../../src/ports/port.errors';
import { failureOf } from '../../support/failure-of';
import {
  KEY,
  MINUTE,
  NOW,
  card,
  merchantInfo,
  merchantInfoWith,
  setup,
  tokenResponse,
} from '../../support/gateway-views';
import { sentJson } from '../../support/scripted-fetch';

afterEach(() => {
  jest.useRealTimers();
});

describe('getLegalTerms', () => {
  it('getLegalTerms asks for the merchant by its public key and maps both contracts', async () => {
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
    expect(call?.url).toBe(`https://sandbox.test/v1/merchants/${KEY}`);
    expect(call?.init).toMatchObject({ method: 'GET' });
    expect(call?.init.body).toBeUndefined();
  });

  it('getLegalTerms sends no custom request header, so a browser needs no preflight', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }]);

    await gateway.getLegalTerms();

    expect(fetchFn.calls[0]?.init.headers).toEqual({ Accept: 'application/json' });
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

  it('uses validity_ends_at over expires_at when the gateway sends both', async () => {
    const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
    const { gateway } = setup([
      {
        status: 201,
        json: tokenResponse({ expires_at: at(2 * MINUTE), validity_ends_at: at(10 * MINUTE) }),
      },
      {
        status: 201,
        json: tokenResponse({ expires_at: at(2 * MINUTE), validity_ends_at: at(48 * 60 * MINUTE) }),
      },
      { status: 201, json: tokenResponse({ expires_at: at(10 * MINUTE), validity_ends_at: null }) },
    ]);

    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 9 * MINUTE);
    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 30 * MINUTE);
    expect((await gateway.tokenizeCard(card)).expiresAt).toBe(NOW + 9 * MINUTE);
  });

  it('a body without an id or with a bad expires_at is invalid-response', async () => {
    const { gateway } = setup([
      { status: 201, json: { data: { brand: 'VISA', last_four: '4242' } } },
      { status: 201, json: tokenResponse({ expires_at: 'tomorrow' }) },
      { status: 201, json: tokenResponse({ validity_ends_at: 'tomorrow' }) },
      { status: 201, json: {} },
    ]);

    for (let attempt = 0; attempt < 4; attempt += 1) {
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

describe('the base URL', () => {
  it('the gateway adapter calls {base}/merchants/{key} and {base}/tokens/cards on a base that already has /v1', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }, { status: 201, json: tokenResponse() }]);

    await gateway.getLegalTerms();
    await gateway.tokenizeCard(card);

    expect(fetchFn.calls.map((call) => call.url)).toEqual([
      `https://sandbox.test/v1/merchants/${KEY}`,
      'https://sandbox.test/v1/tokens/cards',
    ]);
  });

  it('strips a trailing slash from the base', async () => {
    const { gateway, fetchFn } = setup([{ json: merchantInfo }], 'https://sandbox.test/v1/');

    await gateway.getLegalTerms();

    expect(fetchFn.calls[0]?.url).toBe(`https://sandbox.test/v1/merchants/${KEY}`);
  });
});
