import { describe, expect, it } from '@jest/globals';

import { addBusinessDays, formatDateTime, formatDeliveryWindow } from '../../src/domain/dates';

/** Espacios duros o finos de `Intl` como espacios normales. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

describe('formatDeliveryWindow', () => {
  it('names the month once when both days share it', () => {
    expect(formatDeliveryWindow('2026-12-02T15:00:00Z', '2026-12-04T15:00:00Z')).toBe(
      'entre el 2 y el 4 de diciembre',
    );
  });

  it('names both months when the window crosses them', () => {
    expect(formatDeliveryWindow('2026-11-30T15:00:00Z', '2026-12-02T15:00:00Z')).toBe(
      'entre el 30 de noviembre y el 2 de diciembre',
    );
    expect(formatDeliveryWindow('2026-12-30T15:00:00Z', '2027-01-04T15:00:00Z')).toBe(
      'entre el 30 de diciembre y el 4 de enero',
    );
  });

  it('uses Bogotá time', () => {
    // 03:00 UTC es la noche anterior en Colombia.
    expect(formatDeliveryWindow('2026-12-02T03:00:00Z', '2026-12-04T15:00:00Z')).toBe(
      'entre el 1 y el 4 de diciembre',
    );
    expect(formatDeliveryWindow('2026-12-01T03:00:00Z', '2026-12-02T15:00:00Z')).toBe(
      'entre el 30 de noviembre y el 2 de diciembre',
    );
  });
});

describe('formatDateTime', () => {
  it('joins the day and the time with a comma, never with the connector of the platform', () => {
    const text = formatDateTime('2026-11-28T16:42:00Z');

    expect(text).toMatch(/^28 de noviembre, 11:42 a\.\sm\.$/);
    expect(text).not.toContain('a las');
    expect(text).not.toContain('\u202f');
  });

  it('writes the day, the month and the time in Bogotá', () => {
    expect(plain(formatDateTime('2026-11-28T16:42:00Z'))).toBe('28 de noviembre, 11:42 a. m.');
    expect(plain(formatDateTime('2026-11-28T22:05:00Z'))).toBe('28 de noviembre, 5:05 p. m.');
  });

  it('uses Bogotá time', () => {
    expect(plain(formatDateTime('2026-12-02T03:00:00Z'))).toBe('1 de diciembre, 10:00 p. m.');
  });
});

describe('addBusinessDays', () => {
  it('skips the weekend and keeps the time of the day', () => {
    // Viernes 27, 10:00 en Bogotá.
    expect(addBusinessDays(new Date('2026-11-27T15:00:00Z'), 1).toISOString()).toBe(
      '2026-11-30T15:00:00.000Z',
    );
    expect(addBusinessDays(new Date('2026-11-27T15:00:00Z'), 4).toISOString()).toBe(
      '2026-12-03T15:00:00.000Z',
    );
    expect(addBusinessDays(new Date('2026-11-27T15:00:00Z'), 0).toISOString()).toBe(
      '2026-11-27T15:00:00.000Z',
    );
  });

  it('counts the days in Colombia time, not in the time zone of the machine', () => {
    // Viernes 22:00 en Bogotá.
    expect(addBusinessDays(new Date('2026-11-28T03:00:00Z'), 1).toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    );
  });

  it('rejects a number of days that is not a non-negative integer', () => {
    expect(() => addBusinessDays(new Date('2026-11-27T15:00:00Z'), -1)).toThrow(RangeError);
    expect(() => addBusinessDays(new Date('2026-11-27T15:00:00Z'), 1.5)).toThrow(RangeError);
  });
});
