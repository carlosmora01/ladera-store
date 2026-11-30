import { describe, expect, it } from '@jest/globals';

import {
  BRAND_LABEL,
  detectBrand,
  formatCardNumber,
  formatExpiry,
  isExpired,
  lastFour,
  onlyDigits,
  parseExpiry,
  passesLuhn,
  toGatewayExpiry,
} from '../../src/domain/card';

describe('detectBrand', () => {
  it('knows Visa and the two Mastercard ranges', () => {
    expect(detectBrand('4242 4242 4242 4242')).toBe('VISA');
    expect(detectBrand('5555 5555 5555 4444')).toBe('MASTERCARD');
    expect(detectBrand('2221 0000 0000 0009')).toBe('MASTERCARD');
    expect(detectBrand('2720 9999 9999 9999')).toBe('MASTERCARD');
  });

  it('does not know the rest', () => {
    expect(detectBrand('3782 822463 10005')).toBe('UNKNOWN');
    expect(detectBrand('2220 0000 0000 0000')).toBe('UNKNOWN');
    expect(detectBrand('2721 0000 0000 0000')).toBe('UNKNOWN');
    expect(detectBrand('222')).toBe('UNKNOWN');
    expect(detectBrand('')).toBe('UNKNOWN');
  });
});

describe('passesLuhn', () => {
  it('accepts a valid number and rejects one digit off', () => {
    expect(passesLuhn('4242424242424242')).toBe(true);
    expect(passesLuhn('4242 4242 4242 4242')).toBe(true);
    expect(passesLuhn('4242424242424241')).toBe(false);
  });

  it('rejects numbers that are too short', () => {
    expect(passesLuhn('4242')).toBe(false);
    expect(passesLuhn('')).toBe(false);
  });
});

describe('formatting', () => {
  it('groups the card number by four and keeps at most 16 digits', () => {
    expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242');
    expect(formatCardNumber('42424')).toBe('4242 4');
    expect(formatCardNumber('4242-4242 4242 4242 99')).toBe('4242 4242 4242 4242');
    expect(formatCardNumber('')).toBe('');
  });

  it('puts the slash in the expiry', () => {
    expect(formatExpiry('1228')).toBe('12/28');
    expect(formatExpiry('12')).toBe('12');
    expect(formatExpiry('122')).toBe('12/2');
    expect(formatExpiry('1')).toBe('1');
    expect(formatExpiry('12/28 99')).toBe('12/28');
  });

  it('keeps only digits and the last four', () => {
    expect(onlyDigits('4242 4242-abc')).toBe('42424242');
    expect(lastFour('4242 4242 4242 1234')).toBe('1234');
    expect(BRAND_LABEL).toEqual({ VISA: 'Visa', MASTERCARD: 'Mastercard', UNKNOWN: 'Tarjeta' });
  });
});

describe('expiry', () => {
  it('parses MM/AA and rejects what is not a month', () => {
    expect(parseExpiry('08/28')).toEqual({ month: 8, year: 2028 });
    expect(parseExpiry('13/28')).toBeNull();
    expect(parseExpiry('00/28')).toBeNull();
    expect(parseExpiry('8/28')).toBeNull();
    expect(parseExpiry('0828')).toBeNull();
  });

  it('expires at the end of the month it names', () => {
    expect(isExpired(3, 2024, new Date(2026, 10, 29))).toBe(true);
    expect(isExpired(10, 2026, new Date(2026, 10, 29))).toBe(true);
    expect(isExpired(11, 2026, new Date(2026, 10, 29))).toBe(false);
    expect(isExpired(1, 2027, new Date(2026, 10, 29))).toBe(false);
  });

  it('turns MM/AA into the two-digit month and year the gateway wants', () => {
    expect(toGatewayExpiry('08/28')).toEqual({ expMonth: '08', expYear: '28' });
    expect(toGatewayExpiry('12/31')).toEqual({ expMonth: '12', expYear: '31' });
    expect(toGatewayExpiry('13/28')).toBeNull();
    expect(toGatewayExpiry('1228')).toBeNull();
  });
});
