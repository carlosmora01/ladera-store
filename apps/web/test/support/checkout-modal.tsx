import { jest } from '@jest/globals';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CardSummary, LegalTerms } from '../../src/domain/checkout';
import type { CardForm, DeliveryForm } from '../../src/domain/validation';
import { CheckoutModal } from '../../src/ui/checkout/CheckoutModal';

export type Props = Parameters<typeof CheckoutModal>[0];
export type User = ReturnType<typeof userEvent.setup>;

// Sin pausas entre teclas: el formulario vuelve a validarse en cada una.
export const setup = () => userEvent.setup({ delay: null });

export const noop = () => undefined;

export const SUMMARY: CardSummary = {
  token: 'tok_fake_visa',
  brand: 'VISA',
  last4: '4242',
  holder: 'ANA GOMEZ',
  installments: 1,
  expiresAt: 1_900_000_000_000,
};

export const LEGAL: LegalTerms = {
  endUserPolicy: { token: 'fake-end-user-policy', permalink: 'https://example.com/policy.pdf' },
  personalDataAuth: { token: 'fake-personal-data-auth', permalink: 'https://example.com/data.pdf' },
};

export const DELIVERY: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@correo.com',
  phone: '300 123 4567',
  address: 'Carrera 43A # 7-50',
  addressDetail: 'Torre 2, 302',
  city: 'Medellín',
  region: 'Antioquia',
};

export const CARD_NUMBER = '4242424242424242';
export const CVC = '731';

export const tokenizer = () => jest.fn<(card: CardForm) => Promise<CardSummary>>().mockResolvedValue(SUMMARY);

export const modal = (props: Partial<Props> = {}) => (
  <CheckoutModal
    contextLine="Geisha, 1 bolsa"
    closeLabel="Cerrar y volver al carrito"
    initialDelivery={null}
    savedCard={null}
    notice={null}
    initialRemember={false}
    initialAccepted={false}
    onForgetDelivery={noop}
    legal={LEGAL}
    legalError={false}
    onRetryLegal={noop}
    onClose={noop}
    onTokenize={tokenizer()}
    onSubmit={noop}
    {...props}
  />
);

export const field = (label: string) => screen.getByLabelText(label);

export async function fillCard(user: User) {
  await user.click(field('Número de la tarjeta'));
  await user.paste(CARD_NUMBER);
  await user.click(field('Vence'));
  await user.paste('1245');
  await user.click(field('CVC'));
  await user.paste(CVC);
  await user.click(field('Nombre como aparece en la tarjeta'));
  await user.paste('ANA GOMEZ');
}

export const continueButton = (name: RegExp | string) => screen.getByRole('button', { name });
