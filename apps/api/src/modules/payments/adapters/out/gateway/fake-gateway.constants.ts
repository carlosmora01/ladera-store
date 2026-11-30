// La tarjeta lenta queda PENDING este tiempo y después se aprueba.
export const SLOW_CARD_PENDING_MS = 45_000;

export const FAKE_TERMS_PERMALINKS = {
  endUserPolicy: 'https://example.com/legal/end-user-policy',
  personalDataAuth: 'https://example.com/legal/personal-data-auth',
} as const;
