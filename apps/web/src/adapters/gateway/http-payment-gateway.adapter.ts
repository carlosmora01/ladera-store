import type { z } from 'zod';

import { detectBrand, onlyDigits, toGatewayExpiry, type CardBrand, type CardField } from '../../domain/card';
import { CARD_TOKEN_MAX_AGE_MS, type CardSummary, type LegalTerms } from '../../domain/checkout';
import type { CardForm } from '../../domain/validation';
import { ConnectionError, GatewayError } from '../../ports/port.errors';
import type { PaymentGateway } from '../../ports/payment-gateway.port';
import { fetchJson, type FetchLike } from '../http/fetch-json';
import { cardTokenSchema, merchantInfoSchema, rejectionSchema } from './gateway.schemas';

const ONE_MINUTE_MS = 60_000;

/** Los campos de la pasarela, por campo del formulario y en el orden en que se marcan. */
const REJECTED_FIELDS: readonly (readonly [CardField, readonly string[]])[] = [
  ['number', ['number']],
  ['expiry', ['exp_month', 'exp_year']],
  ['cvc', ['cvc']],
  ['holder', ['card_holder']],
];

function rejectedField(body: unknown): CardField | undefined {
  const parsed = rejectionSchema.safeParse(body);
  if (!parsed.success) return undefined;
  const { messages } = parsed.data.error;
  return REJECTED_FIELDS.find(([, names]) => names.some((name) => name in messages))?.[0];
}

const toBrand = (gatewayBrand: string | null | undefined, number: string): CardBrand => {
  const brand = gatewayBrand?.toUpperCase();
  return brand === 'VISA' || brand === 'MASTERCARD' ? brand : detectBrand(number);
};

export function createHttpPaymentGateway(options: {
  baseUrl: string;
  publicKey: string;
  fetch: FetchLike;
  timeoutMs?: number;
  now?: () => number;
}): PaymentGateway {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const { publicKey, timeoutMs = 10_000, now = Date.now } = options;

  /** El estado manda: 4xx es `rejected` y 5xx es `network`, con o sin cuerpo; un 2xx se valida con el esquema. */
  async function send<T>(schema: z.ZodType<T>, path: string, init: RequestInit): Promise<T> {
    let response: Awaited<ReturnType<typeof fetchJson>>;
    try {
      response = await fetchJson(options.fetch, `${baseUrl}${path}`, {
        ...init,
        cache: 'no-store',
        timeoutMs,
        allowInvalidBody: true,
      });
    } catch (error) {
      throw new GatewayError(error instanceof ConnectionError ? error.reason : 'network');
    }
    const { status, body } = response;
    if (status >= 400 && status < 500) throw new GatewayError('rejected', rejectedField(body));
    if (status >= 500) throw new GatewayError('network');
    const parsed = schema.safeParse(body);
    if (status < 200 || status >= 300 || !parsed.success) throw new GatewayError('invalid-response');
    return parsed.data;
  }

  return {
    async getLegalTerms(signal?: AbortSignal): Promise<LegalTerms> {
      // Sin cabeceras propias: así el navegador no pide un preflight que la pasarela no contesta.
      const { data } = await send(merchantInfoSchema, `/merchants/${encodeURIComponent(publicKey)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      return {
        endUserPolicy: {
          token: data.presigned_acceptance.acceptance_token,
          permalink: data.presigned_acceptance.permalink,
        },
        personalDataAuth: {
          token: data.presigned_personal_data_auth.acceptance_token,
          permalink: data.presigned_personal_data_auth.permalink,
        },
      };
    },

    async tokenizeCard(card: CardForm, signal?: AbortSignal): Promise<CardSummary> {
      const expiry = toGatewayExpiry(card.expiry);
      if (!expiry) throw new GatewayError('rejected');
      const number = onlyDigits(card.number);
      const holder = card.holder.trim();

      const { data } = await send(cardTokenSchema, '/tokens/cards', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${publicKey}`,
        },
        body: JSON.stringify({
          number,
          cvc: card.cvc,
          exp_month: expiry.expMonth,
          exp_year: expiry.expYear,
          card_holder: holder,
        }),
        signal,
      });

      const maxExpiresAt = now() + CARD_TOKEN_MAX_AGE_MS;
      const validUntil = data.validity_ends_at ?? data.expires_at;
      const gatewayExpiresAt = validUntil ? Date.parse(validUntil) - ONE_MINUTE_MS : maxExpiresAt;
      return {
        token: data.id,
        brand: toBrand(data.brand, number),
        last4: data.last_four,
        holder: holder.toUpperCase(),
        installments: card.installments,
        expiresAt: Math.min(maxExpiresAt, gatewayExpiresAt),
      };
    },
  };
}
