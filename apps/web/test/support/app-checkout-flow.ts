import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

import type { Acceptance, CardSummary } from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';
import type { KeyValueStorage } from '../../src/ports/key-value-storage.port';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { PINK, GEISHA } from './fake-store-harness';
import { saveSeed } from './progress-seeds';

export const CARD_NUMBER = '4242424242424242';
export const CVC = '987';
export const CARD = { number: CARD_NUMBER, cvc: CVC };

export const DELIVERY: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '300 123 4567',
  address: 'Calle 10 # 5-20',
  addressDetail: '',
  city: 'Medellín',
  region: 'Antioquia',
};

const ACCEPTANCE: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};

const field = (label: string) => screen.getByLabelText(label);

async function paste(user: UserEvent, label: string, text: string) {
  await user.click(field(label));
  await user.paste(text);
}

/** Escribe la tarjeta en el paso de tarjeta. */
export async function fillCard(user: UserEvent, number = CARD_NUMBER) {
  await paste(user, 'Número de la tarjeta', number);
  await paste(user, 'Vence', '1245');
  await paste(user, 'CVC', CVC);
  await paste(user, 'Nombre como aparece en la tarjeta', 'ANA GOMEZ');
}

/** Escribe la entrega y acepta los dos contratos; con `remember` marca recordar. */
export async function fillDelivery(user: UserEvent, options: { remember?: boolean } = {}) {
  await paste(user, 'Nombre y apellido', DELIVERY.fullName);
  await paste(user, 'Correo electrónico', DELIVERY.email);
  await paste(user, 'Celular', '3001234567');
  await paste(user, 'Dirección', DELIVERY.address);
  await paste(user, 'Ciudad', DELIVERY.city);
  if (options.remember) await user.click(field('Recordar mis datos de entrega en este dispositivo'));
  await user.click(screen.getByRole('checkbox', { name: /Acepto el reglamento de uso/ }));
  await user.click(screen.getByRole('checkbox', { name: /Autorizo el tratamiento de mis datos personales/ }));
}

/** Del carrito al resumen, escribiendo la tarjeta y la entrega. */
export async function reachSummary(user: UserEvent, options: { remember?: boolean; card?: string } = {}) {
  await user.click(await screen.findByRole('button', { name: 'Pagar con tarjeta de crédito' }));
  await fillCard(user, options.card);
  await user.click(screen.getByRole('button', { name: 'Continuar a la entrega' }));
  await screen.findByRole('heading', { name: 'Datos de entrega' });
  await fillDelivery(user, options);
  await user.click(screen.getByRole('button', { name: 'Continuar al resumen' }));
  await screen.findByRole('heading', { name: 'Revisa tu pedido' });
}

/** El progreso de quien ya tiene `quantity` bolsas de un café en el carrito. */
export function seedCart(storage: KeyValueStorage, now: number, productId = PINK, quantity = 2, stock = 24) {
  saveSeed(storage, now, [cartActions.itemAdded({ productId, quantity, stock })]);
}

/** El progreso de quien ya tiene el carrito, la entrega, la tarjeta y los contratos listos para el resumen. */
export function seedReadyCheckout(
  storage: KeyValueStorage,
  now: number,
  options: { productId?: string; quantity?: number; stock?: number; remember?: boolean } = {},
) {
  const { productId = PINK, quantity = 2, stock = productId === GEISHA ? 3 : 24, remember = false } = options;
  const card: CardSummary = {
    token: 'tok_fake_abcd1234_4242',
    brand: 'VISA',
    last4: '4242',
    holder: 'ANA GOMEZ',
    installments: 1,
    expiresAt: now + 1_800_000,
  };
  saveSeed(storage, now, [
    cartActions.itemAdded({ productId, quantity, stock }),
    checkoutActions.started({ type: 'cart' }),
    checkoutActions.detailsSubmitted({ delivery: DELIVERY, card, acceptance: ACCEPTANCE, remember }),
  ]);
}
