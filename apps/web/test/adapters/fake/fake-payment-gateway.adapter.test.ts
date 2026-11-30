import { afterEach, describe, expect, it, jest } from '@jest/globals';

import {
  createFakePaymentGateway,
  fakeTokenLast4,
} from '../../../src/adapters/fake/fake-payment-gateway.adapter';
import type { CardForm } from '../../../src/domain/validation';
import { GatewayError } from '../../../src/ports/port.errors';
import { failureOf } from '../../support/failure-of';

afterEach(() => {
  jest.useRealTimers();
});

const NOW = Date.parse('2026-11-27T15:00:00Z');

const card: CardForm = {
  number: '4242 4242 4242 4242',
  holder: '  Ana Gómez ',
  expiry: '12/28',
  cvc: '123',
  installments: 3,
};

function setup() {
  return createFakePaymentGateway({ latencyMs: 0, now: () => NOW, random: () => 0.5 });
}

describe('tokenizeCard', () => {
  it('tokenizes 4242 4242 4242 4242 into /^tok_fake_[a-z0-9]{8}_4242$/ with VISA and expiresAt in 30 min', async () => {
    const summary = await setup().tokenizeCard(card);

    expect(summary.token).toMatch(/^tok_fake_[a-z0-9]{8}_4242$/);
    expect(summary).toEqual({
      token: summary.token,
      brand: 'VISA',
      last4: '4242',
      holder: 'ANA GÓMEZ',
      installments: 3,
      expiresAt: NOW + 30 * 60 * 1000,
    });
  });

  it('takes the brand from the number and the last digits from the number', async () => {
    const summary = await setup().tokenizeCard({ ...card, number: '5555 5555 5555 4444' });
    expect(summary).toMatchObject({ brand: 'MASTERCARD', last4: '4444' });
    expect(summary.token).toMatch(/_4444$/);
  });

  it('gives a different token each time the random source changes', async () => {
    let step = 0;
    const gateway = createFakePaymentGateway({
      latencyMs: 0,
      now: () => NOW,
      random: () => (step++ % 36) / 36,
    });
    const first = await gateway.tokenizeCard(card);
    const second = await gateway.tokenizeCard(card);
    expect(second.token).not.toBe(first.token);
  });

  it('an invalid card is GatewayError rejected', async () => {
    const gateway = setup();
    const invalid: CardForm[] = [
      { ...card, number: '4242 4242 4242 4241' },
      { ...card, number: '3782 822463 10005' },
      { ...card, expiry: '03/24' },
      { ...card, cvc: '12' },
      { ...card, holder: 'A' },
    ];

    for (const form of invalid) {
      const error = await gateway.tokenizeCard(form).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(GatewayError);
      expect(error).toMatchObject({ reason: 'rejected' });
      expect(JSON.stringify(error) + String(error)).not.toContain(form.number);
    }
  });

  it('names the field that makes the card invalid', async () => {
    const gateway = setup();
    const fieldOf = async (form: CardForm) => {
      const error = await failureOf(gateway.tokenizeCard(form));
      return error instanceof GatewayError ? error.field : 'not a GatewayError';
    };

    expect(await fieldOf({ ...card, number: '4242 4242 4242 4241' })).toBe('number');
    expect(await fieldOf({ ...card, expiry: '03/24' })).toBe('expiry');
    expect(await fieldOf({ ...card, cvc: '12' })).toBe('cvc');
    expect(await fieldOf({ ...card, holder: 'Ana' })).toBe('holder');
  });

  it('tokenizes the Mastercard test cards of the sandbox', async () => {
    const gateway = setup();

    for (const number of ['2303 7799 5100 0297', '2303 7799 5100 0354']) {
      expect(await gateway.tokenizeCard({ ...card, number })).toMatchObject({ brand: 'MASTERCARD' });
    }
  });

  it("failNext('tokenizeCard') is GatewayError network", async () => {
    const gateway = setup();
    gateway.failNext('tokenizeCard');

    await expect(gateway.tokenizeCard(card)).rejects.toMatchObject({ reason: 'network' });
    await expect(gateway.tokenizeCard(card)).resolves.toMatchObject({ last4: '4242' });
  });

  it('waits latencyMs', async () => {
    jest.useFakeTimers();
    const gateway = createFakePaymentGateway({ latencyMs: 400, now: () => NOW });
    let answered = false;
    const pending = gateway.tokenizeCard(card).then(() => {
      answered = true;
    });

    await jest.advanceTimersByTimeAsync(399);
    expect(answered).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await pending;
    expect(answered).toBe(true);
  });
});

describe('a signal that is already aborted', () => {
  it('makes the call fail as a network error', async () => {
    const gateway = setup();
    const controller = new AbortController();
    controller.abort();

    await expect(gateway.getLegalTerms(controller.signal)).rejects.toMatchObject({ reason: 'network' });
    await expect(gateway.tokenizeCard(card, controller.signal)).rejects.toMatchObject({ reason: 'network' });
  });
});

describe('getLegalTerms', () => {
  it('gives both contracts with their fake tokens and https permalinks', async () => {
    const terms = await setup().getLegalTerms();

    expect(terms.endUserPolicy.token).toBe('fake-end-user-policy');
    expect(terms.personalDataAuth.token).toBe('fake-personal-data-auth');
    expect(terms.endUserPolicy.permalink).toMatch(/^https:\/\/example\.com\/legal\/.+-de-prueba\.pdf$/);
    expect(terms.personalDataAuth.permalink).toMatch(/^https:\/\/example\.com\/legal\/.+-de-prueba\.pdf$/);
  });

  it("failNext('getLegalTerms') is GatewayError network", async () => {
    const gateway = setup();
    gateway.failNext('getLegalTerms');

    await expect(gateway.getLegalTerms()).rejects.toMatchObject({ reason: 'network' });
    await expect(gateway.getLegalTerms()).resolves.toBeDefined();
  });
});

describe('fakeTokenLast4', () => {
  it('reads the last four digits of a fake token and nothing else', () => {
    expect(fakeTokenLast4('tok_fake_abcd1234_4242')).toBe('4242');
    expect(fakeTokenLast4('tok_fake_abcd1234_424')).toBeNull();
    expect(fakeTokenLast4('tok_other_abcd1234_4242')).toBeNull();
    expect(fakeTokenLast4('')).toBeNull();
  });
});
