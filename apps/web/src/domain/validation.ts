import { detectBrand, isExpired, onlyDigits, parseExpiry, passesLuhn } from './card';
import { REGIONS } from './places';

export interface CardForm {
  number: string;
  holder: string;
  expiry: string;
  cvc: string;
  installments: number;
}

export interface DeliveryForm {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  addressDetail: string;
  city: string;
  region: string;
}

export type Errors<T> = Partial<Record<keyof T, string>>;

export const FIELD_MAX_LENGTH = {
  fullName: 80,
  email: 254,
  address: 120,
  addressDetail: 120,
  city: 60,
} as const;

const tooLong = (value: string, max: number): boolean => value.trim().length > max;
const tooLongMessage = (max: number): string => `Escribe máximo ${max} caracteres.`;

export function validateCard(card: CardForm, today = new Date()): Errors<CardForm> {
  const errors: Errors<CardForm> = {};
  const digits = onlyDigits(card.number);

  if (digits.length === 0) {
    errors.number = 'Escribe el número de la tarjeta.';
  } else if (detectBrand(digits) === 'UNKNOWN') {
    errors.number = 'Solo aceptamos Visa y Mastercard.';
  } else if (digits.length !== 16 || !passesLuhn(digits)) {
    errors.number = 'Revisa el número: no corresponde a una tarjeta válida.';
  }

  if (card.holder.trim().length < 5) {
    errors.holder = 'Escribe el nombre completo, tal como aparece en la tarjeta.';
  } else if (!/^[\p{L} '.-]+$/u.test(card.holder.trim())) {
    errors.holder = 'Escribe el nombre tal como aparece en la tarjeta.';
  }

  const expiry = parseExpiry(card.expiry);
  if (!expiry) {
    errors.expiry = 'Escribe la fecha como MM/AA.';
  } else if (isExpired(expiry.month, expiry.year, today)) {
    errors.expiry = 'Esta tarjeta ya venció.';
  }

  if (!/^\d{3}$/.test(card.cvc)) {
    errors.cvc = 'Son los 3 números del respaldo.';
  }

  return errors;
}

export function validateDelivery(delivery: DeliveryForm): Errors<DeliveryForm> {
  const errors: Errors<DeliveryForm> = {};

  if (delivery.fullName.trim().split(/\s+/).length < 2) {
    errors.fullName = 'Escribe tu nombre y apellido.';
  } else if (tooLong(delivery.fullName, FIELD_MAX_LENGTH.fullName)) {
    errors.fullName = tooLongMessage(FIELD_MAX_LENGTH.fullName);
  }

  if (!isEmail(delivery.email)) {
    errors.email = 'Escribe un correo válido, como nombre@ejemplo.com.';
  } else if (tooLong(delivery.email, FIELD_MAX_LENGTH.email)) {
    errors.email = tooLongMessage(FIELD_MAX_LENGTH.email);
  }

  if (!/^3\d{9}$/.test(onlyDigits(delivery.phone))) {
    errors.phone = 'El celular tiene 10 números y empieza por 3.';
  }

  if (delivery.address.trim().length < 6) {
    errors.address = 'Escribe la dirección de entrega.';
  } else if (tooLong(delivery.address, FIELD_MAX_LENGTH.address)) {
    errors.address = tooLongMessage(FIELD_MAX_LENGTH.address);
  }

  if (tooLong(delivery.addressDetail, FIELD_MAX_LENGTH.addressDetail)) {
    errors.addressDetail = tooLongMessage(FIELD_MAX_LENGTH.addressDetail);
  }

  if (delivery.city.trim().length < 3) {
    errors.city = 'Escribe la ciudad.';
  } else if (tooLong(delivery.city, FIELD_MAX_LENGTH.city)) {
    errors.city = tooLongMessage(FIELD_MAX_LENGTH.city);
  }

  if (!REGIONS.includes(delivery.region)) {
    errors.region = 'Elige un departamento.';
  }

  return errors;
}

/** Un correo con la forma que acepta el API. */
export const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value.trim());

export const hasErrors = (errors: object): boolean => Object.keys(errors).length > 0;
