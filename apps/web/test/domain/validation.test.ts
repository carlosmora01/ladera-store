import { describe, expect, it } from '@jest/globals';

import {
  FIELD_MAX_LENGTH,
  hasErrors,
  validateCard,
  isEmail,
  validateDelivery,
  type CardForm,
  type DeliveryForm,
} from '../../src/domain/validation';

const TODAY = new Date(2026, 10, 29);

const validCard: CardForm = {
  number: '4242 4242 4242 4242',
  holder: 'Carlos Pérez',
  expiry: '12/28',
  cvc: '123',
  installments: 1,
};

const validDelivery: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '311 234 5678',
  address: 'Calle 10 # 5-20',
  addressDetail: 'Apto 301',
  city: 'Medellín',
  region: 'Antioquia',
};

describe('validateCard', () => {
  it('has no errors for a valid card', () => {
    expect(validateCard(validCard, TODAY)).toEqual({});
  });

  it('asks for the number, and only accepts Visa and Mastercard', () => {
    expect(validateCard({ ...validCard, number: '' }, TODAY).number).toBe('Escribe el número de la tarjeta.');
    expect(validateCard({ ...validCard, number: '3782 822463 10005' }, TODAY).number).toBe(
      'Solo aceptamos Visa y Mastercard.',
    );
  });

  it('rejects a number that fails Luhn or is too short', () => {
    const message = 'Revisa el número: no corresponde a una tarjeta válida.';
    expect(validateCard({ ...validCard, number: '5555 5555 5555 4440' }, TODAY).number).toBe(message);
    expect(validateCard({ ...validCard, number: '4242 4242' }, TODAY).number).toBe(message);
  });

  it('checks the holder', () => {
    const message = 'Escribe el nombre tal como aparece en la tarjeta.';
    expect(validateCard({ ...validCard, holder: 'Carlos 123' }, TODAY).holder).toBe(message);
    expect(validateCard({ ...validCard, holder: "María O'Neil-Ñáñez" }, TODAY).holder).toBeUndefined();
  });

  it('asks for a holder of at least 5 characters, as the gateway does', () => {
    const message = 'Escribe el nombre completo, tal como aparece en la tarjeta.';
    for (const holder of ['', 'Ab', 'Ana', 'Anas', '  Ana  ']) {
      expect(validateCard({ ...validCard, holder }, TODAY).holder).toBe(message);
    }
    expect(validateCard({ ...validCard, holder: 'Ana G' }, TODAY).holder).toBeUndefined();
    expect(validateCard({ ...validCard, holder: ' Ana G ' }, TODAY).holder).toBeUndefined();
  });

  it('checks the expiry format and that the card has not expired', () => {
    expect(validateCard({ ...validCard, expiry: '1228' }, TODAY).expiry).toBe('Escribe la fecha como MM/AA.');
    expect(validateCard({ ...validCard, expiry: '03/24' }, TODAY).expiry).toBe('Esta tarjeta ya venció.');
  });

  it('asks for three digits in the cvc', () => {
    expect(validateCard({ ...validCard, cvc: '12' }, TODAY).cvc).toBe('Son los 3 números del respaldo.');
    expect(validateCard({ ...validCard, cvc: '12a' }, TODAY).cvc).toBe('Son los 3 números del respaldo.');
  });
});

describe('validateDelivery', () => {
  it('has no errors for valid data, with or without the optional detail', () => {
    expect(validateDelivery(validDelivery)).toEqual({});
    expect(validateDelivery({ ...validDelivery, addressDetail: '' })).toEqual({});
  });

  it('gives the exact message of each invalid field', () => {
    const errors = validateDelivery({
      fullName: 'Ana',
      email: 'ana@',
      phone: '211 234 5678',
      address: 'Calle',
      addressDetail: '',
      city: 'Me',
      region: '',
    });
    expect(errors).toEqual({
      fullName: 'Escribe tu nombre y apellido.',
      email: 'Escribe un correo válido, como nombre@ejemplo.com.',
      phone: 'El celular tiene 10 números y empieza por 3.',
      address: 'Escribe la dirección de entrega.',
      city: 'Escribe la ciudad.',
      region: 'Elige un departamento.',
    });
  });

  it('requires the region to be one of the departments of the list', () => {
    const message = 'Elige un departamento.';
    expect(validateDelivery({ ...validDelivery, region: 'Atlantis' }).region).toBe(message);
    expect(validateDelivery({ ...validDelivery, region: 'Bogotá D.C.' }).region).toBe(message);
    expect(validateDelivery({ ...validDelivery, region: 'Bogotá D. C.' })).toEqual({});
  });

  it('counts the digits of the phone, not its format', () => {
    expect(validateDelivery({ ...validDelivery, phone: '(311) 234-5678' })).toEqual({});
    expect(validateDelivery({ ...validDelivery, phone: '311 234 567' }).phone).toBe(
      'El celular tiene 10 números y empieza por 3.',
    );
  });

  it('rejects a city longer than 60 characters', () => {
    expect(validateDelivery({ ...validDelivery, city: 'a'.repeat(61) }).city).toBe(
      'Escribe máximo 60 caracteres.',
    );
    expect(validateDelivery({ ...validDelivery, city: 'a'.repeat(60) })).toEqual({});
  });

  it('rejects every field longer than the backend accepts and ignores surrounding spaces', () => {
    const errors = validateDelivery({
      ...validDelivery,
      fullName: `${'a'.repeat(40)} ${'b'.repeat(40)}`,
      email: `${'a'.repeat(250)}@example.com`,
      address: 'c'.repeat(121),
      addressDetail: 'd'.repeat(121),
    });
    expect(errors).toEqual({
      fullName: 'Escribe máximo 80 caracteres.',
      email: 'Escribe máximo 254 caracteres.',
      address: 'Escribe máximo 120 caracteres.',
      addressDetail: 'Escribe máximo 120 caracteres.',
    });
    expect(validateDelivery({ ...validDelivery, address: `  ${'c'.repeat(120)}  ` })).toEqual({});
  });

  it('keeps the limits the inputs and the backend share', () => {
    expect(FIELD_MAX_LENGTH).toEqual({
      fullName: 80,
      email: 254,
      address: 120,
      addressDetail: 120,
      city: 60,
    });
  });
});

describe('isEmail', () => {
  it('accepts name@example.com, trimmed, and nothing else', () => {
    expect(isEmail('ana@example.com')).toBe(true);
    expect(isEmail('  ana@example.com ')).toBe(true);
    for (const wrong of [
      'ana',
      'ana@',
      'ana@example',
      'a na@example.com',
      '@example.com',
      'ana@example..com',
      'ana@.example.com',
      'ana@example.com.',
      'ana@@example.com',
      '',
    ]) {
      expect(isEmail(wrong)).toBe(false);
    }
  });

  it('accepts a subdomain', () => {
    expect(isEmail('ana@mail.example.com')).toBe(true);
  });
});

describe('hasErrors', () => {
  it('is true only when there is a message', () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ city: 'Escribe la ciudad.' })).toBe(true);
  });
});
