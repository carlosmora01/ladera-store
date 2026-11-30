import { expect } from '@jest/globals';

import { createHttpPaymentGateway } from '../../src/adapters/gateway/http-payment-gateway.adapter';
import { PUBLIC_SANDBOX_KEY_PREFIXES } from '../../src/config/web-config';
import type { CardForm } from '../../src/domain/validation';
import { scriptedFetch, type ScriptedResponse } from './scripted-fetch';

export const BASE = 'https://sandbox.test/v1';
export const KEY = `${PUBLIC_SANDBOX_KEY_PREFIXES[0]}not-a-real-key`;
export const NOW = Date.parse('2026-11-27T15:00:00Z');
export const MINUTE = 60_000;

export const card: CardForm = {
  number: '4242 4242 4242 4242',
  holder: '  Ana Gómez ',
  expiry: '08/28',
  cvc: '123',
  installments: 3,
};

export const merchantInfoWith = (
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

export const merchantInfo = merchantInfoWith();

export const tokenResponse = (data: Record<string, unknown> = {}) => ({
  status: 'CREATED',
  data: { id: 'tok_fake_abcd1234_4242', brand: 'VISA', last_four: '4242', ...data },
});

export function setup(responses: readonly ScriptedResponse[], baseUrl = BASE) {
  const fetchFn = scriptedFetch(responses);
  const gateway = createHttpPaymentGateway({ baseUrl, publicKey: KEY, fetch: fetchFn, now: () => NOW });
  return { gateway, fetchFn };
}

export function expectNoCardData(error: Error): void {
  const text = [error.message, JSON.stringify(error)].join(' ');
  expect(text).not.toContain('4242424242424242');
  expect(text).not.toContain('4242 4242 4242 4242');
  expect(text).not.toContain('987');
  expect(error.cause).toBeUndefined();
}
