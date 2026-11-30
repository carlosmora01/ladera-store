import type { LegalTerms } from '../../domain/checkout';

const TOKEN_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Contratos de ejemplo con tokens que no se repiten, como los de la pasarela. */
export const freshLegalTerms = (pickChars: (alphabet: string, length: number) => string): LegalTerms => ({
  endUserPolicy: {
    token: `fake-end-user-policy-${pickChars(TOKEN_ALPHABET, 8)}`,
    permalink: 'https://example.com/legal/reglamento-de-prueba.pdf',
  },
  personalDataAuth: {
    token: `fake-personal-data-auth-${pickChars(TOKEN_ALPHABET, 8)}`,
    permalink: 'https://example.com/legal/datos-personales-de-prueba.pdf',
  },
});
