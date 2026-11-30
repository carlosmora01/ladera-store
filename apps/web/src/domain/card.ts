export type CardBrand = 'VISA' | 'MASTERCARD' | 'UNKNOWN';

export const onlyDigits = (value: string): string => value.replace(/\D/g, '');

export function detectBrand(rawNumber: string): CardBrand {
  const digits = onlyDigits(rawNumber);
  if (digits.startsWith('4')) return 'VISA';
  if (/^5[1-5]/.test(digits)) return 'MASTERCARD';
  const firstFour = Number(digits.slice(0, 4));
  if (digits.length >= 4 && firstFour >= 2221 && firstFour <= 2720) return 'MASTERCARD';
  return 'UNKNOWN';
}

export function passesLuhn(rawNumber: string): boolean {
  const digits = onlyDigits(rawNumber);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/** "4242424242424242" -> "4242 4242 4242 4242" */
export function formatCardNumber(rawNumber: string): string {
  return onlyDigits(rawNumber)
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** "1228" -> "12/28" */
export function formatExpiry(raw: string): string {
  const digits = onlyDigits(raw).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function parseExpiry(value: string): { month: number; year: number } | null {
  const match = /^(\d{2})\/(\d{2})$/.exec(value);
  if (!match) return null;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { month, year };
}

/** Vale hasta el último día del mes. */
export function isExpired(month: number, year: number, today = new Date()): boolean {
  const lastDayOfMonth = new Date(year, month, 0, 23, 59, 59);
  return lastDayOfMonth < today;
}

/** "08/28" -> { expMonth: "08", expYear: "28" } */
export function toGatewayExpiry(expiry: string): { expMonth: string; expYear: string } | null {
  const [, expMonth, expYear] = /^(\d{2})\/(\d{2})$/.exec(expiry) ?? [];
  if (!expMonth || !expYear || !parseExpiry(expiry)) return null;
  return { expMonth, expYear };
}

export const lastFour = (rawNumber: string): string => onlyDigits(rawNumber).slice(-4);

export const BRAND_LABEL: Record<CardBrand, string> = {
  VISA: 'Visa',
  MASTERCARD: 'Mastercard',
  UNKNOWN: 'Tarjeta',
};

export type CardField = 'number' | 'cvc' | 'expiry' | 'holder';

const CARD_FIELDS: readonly CardField[] = ['number', 'cvc', 'expiry', 'holder'];

/** El campo de la tarjeta que dice un error (por ejemplo, el de la pasarela); `null` si no dice ninguno. */
export function cardFieldOf(error: unknown): CardField | null {
  if (typeof error !== 'object' || error === null || !('field' in error)) return null;
  return CARD_FIELDS.find((field) => field === error.field) ?? null;
}
