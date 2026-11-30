// Datos de contacto de quien compra. Es un objeto de valor de solo datos (un `interface` con una fábrica del
// mismo nombre que valida), para poder extenderlo con el `customerId`: `CustomerContact & { customerId }`.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';

// Algo, una arroba, un dominio sin puntos seguidos y al menos un punto: lo demás lo decide el correo real.
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
// Celular colombiano: 10 dígitos, el primero un 3.
const COLOMBIAN_MOBILE = /^3\d{9}$/;

/** El correo como se guarda y se compara: sin espacios en los extremos y en minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export interface CustomerContact {
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
}

export const CustomerContact = {
  create(input: { fullName: string; email: string; phone: string }): Result<CustomerContact, InvalidOrder> {
    const words = input.fullName.split(/\s+/).filter((word) => word !== '');
    if (words.length < 2) {
      return err(invalidOrder('fullName', 'The full name needs at least two words.'));
    }
    const email = normalizeEmail(input.email);
    if (!EMAIL.test(email)) {
      return err(invalidOrder('email', 'The email is not valid.'));
    }
    const phone = input.phone.trim();
    if (!COLOMBIAN_MOBILE.test(phone)) {
      return err(invalidOrder('phone', 'The phone must be a Colombian mobile: 10 digits starting with 3.'));
    }
    return ok({ fullName: words.join(' '), email, phone });
  },
};
