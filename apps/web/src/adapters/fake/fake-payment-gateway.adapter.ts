import { CARD_TOKEN_MAX_AGE_MS, type CardSummary, type LegalTerms } from '../../domain/checkout';
import { detectBrand, lastFour } from '../../domain/card';
import { validateCard, type CardForm } from '../../domain/validation';
import { GatewayError } from '../../ports/port.errors';
import type { PaymentGateway } from '../../ports/payment-gateway.port';

const TOKEN_PATTERN = /^tok_fake_[a-z0-9]{8}_(\d{4})$/;

/** Los cuatro últimos dígitos que lleva un token del doble; `null` si el token no es del doble. */
export const fakeTokenLast4 = (token: string): string | null => TOKEN_PATTERN.exec(token)?.[1] ?? null;

const legalTerms = (): LegalTerms => ({
  endUserPolicy: {
    token: 'fake-end-user-policy',
    permalink: 'https://example.com/legal/reglamento-de-prueba.pdf',
  },
  personalDataAuth: {
    token: 'fake-personal-data-auth',
    permalink: 'https://example.com/legal/datos-personales-de-prueba.pdf',
  },
});

type GatewayOperation = 'tokenizeCard' | 'getLegalTerms';

export type FakePaymentGateway = PaymentGateway & {
  failNext(operation: GatewayOperation, times?: number): void;
};

export function createFakePaymentGateway(
  options: { latencyMs?: number; now?: () => number; random?: () => number } = {},
): FakePaymentGateway {
  const { latencyMs = 400, now = Date.now, random = Math.random } = options;
  const failures = new Map<GatewayOperation, number>();

  /** Espera la latencia; con la señal abortada, falla como una red cortada. */
  const pause = async (signal?: AbortSignal): Promise<void> => {
    if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
    if (signal?.aborted) throw new GatewayError('network');
  };

  const failIfScheduled = (operation: GatewayOperation): void => {
    const left = failures.get(operation) ?? 0;
    if (left <= 0) return;
    failures.set(operation, left - 1);
    throw new GatewayError('network');
  };

  const randomToken = (): string =>
    Array.from({ length: 8 }, () => Math.floor(random() * 36).toString(36)).join('');

  return {
    failNext(operation, times = 1) {
      failures.set(operation, (failures.get(operation) ?? 0) + times);
    },

    async getLegalTerms(signal) {
      await pause(signal);
      failIfScheduled('getLegalTerms');
      return legalTerms();
    },

    async tokenizeCard(card: CardForm, signal): Promise<CardSummary> {
      await pause(signal);
      failIfScheduled('tokenizeCard');
      const invalid = validateCard(card, new Date(now()));
      const field = (['number', 'expiry', 'cvc', 'holder'] as const).find(
        (name) => invalid[name] !== undefined,
      );
      if (field) throw new GatewayError('rejected', field);
      const last4 = lastFour(card.number);
      return {
        token: `tok_fake_${randomToken()}_${last4}`,
        brand: detectBrand(card.number),
        last4,
        holder: card.holder.trim().toUpperCase(),
        installments: card.installments,
        expiresAt: now() + CARD_TOKEN_MAX_AGE_MS,
      };
    },
  };
}
