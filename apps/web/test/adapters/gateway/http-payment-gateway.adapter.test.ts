import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { KEY, MINUTE, NOW, card, setup, tokenResponse } from '../../support/gateway-views';
import { sentJson } from '../../support/scripted-fetch';

afterEach(() => {
  jest.useRealTimers();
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
  it('the gateway adapter calls {base}/tokens/cards on a base that already has /v1', async () => {
    const { gateway, fetchFn } = setup([{ status: 201, json: tokenResponse() }]);

    await gateway.tokenizeCard(card);

    expect(fetchFn.calls.map((call) => call.url)).toEqual(['https://sandbox.test/v1/tokens/cards']);
  });

  it('strips a trailing slash from the base', async () => {
    const { gateway, fetchFn } = setup([{ status: 201, json: tokenResponse() }], 'https://sandbox.test/v1/');

    await gateway.tokenizeCard(card);

    expect(fetchFn.calls[0]?.url).toBe('https://sandbox.test/v1/tokens/cards');
  });
});
