import { describe, expect, it } from '@jest/globals';

import { addBusinessDays } from '../../../../src/modules/checkout/domain/business-days.js';

describe('addBusinessDays', () => {
  it('Friday plus 2 is Tuesday', () => {
    // Viernes 4 de diciembre de 2026, 10:00 en Colombia.
    const result = addBusinessDays(new Date('2026-12-04T15:00:00.000Z'), 2);

    expect(result).toEqual(new Date('2026-12-08T15:00:00.000Z'));
  });

  it('Saturday plus 2 is Tuesday', () => {
    const result = addBusinessDays(new Date('2026-12-05T15:00:00.000Z'), 2);

    expect(result).toEqual(new Date('2026-12-08T15:00:00.000Z'));
  });

  it('uses Colombia time near midnight UTC', () => {
    // 02:00 UTC del sábado 5 es el viernes 4 a las 21:00 en Colombia: el viernes cuenta como hábil.
    const result = addBusinessDays(new Date('2026-12-05T02:00:00.000Z'), 2);

    // Viernes + 2 días hábiles es el martes 8 a las 21:00 en Colombia, o sea el miércoles 9 a las 02:00 UTC.
    expect(result).toEqual(new Date('2026-12-09T02:00:00.000Z'));
  });

  it('does not take a Colombian Saturday evening for a UTC Sunday', () => {
    // 02:00 UTC del domingo 6 es el sábado 5 a las 21:00 en Colombia.
    const result = addBusinessDays(new Date('2026-12-06T02:00:00.000Z'), 1);

    // Sábado + 1 día hábil es el lunes 7 a las 21:00 en Colombia, o sea el martes 8 a las 02:00 UTC.
    expect(result).toEqual(new Date('2026-12-08T02:00:00.000Z'));
  });

  it('skips the weekend in the middle of the count', () => {
    // Jueves + 4 días hábiles: viernes, lunes, martes y miércoles.
    expect(addBusinessDays(new Date('2026-12-03T15:00:00.000Z'), 4)).toEqual(
      new Date('2026-12-09T15:00:00.000Z'),
    );
    // Lunes + 4 días hábiles es el viernes de la misma semana.
    expect(addBusinessDays(new Date('2026-12-07T15:00:00.000Z'), 4)).toEqual(
      new Date('2026-12-11T15:00:00.000Z'),
    );
  });

  it('keeps the time of day and returns the same instant for 0 days', () => {
    const from = new Date('2026-12-05T15:30:45.123Z');

    expect(addBusinessDays(from, 0)).toEqual(from);
    expect(addBusinessDays(from, 0)).not.toBe(from);
  });

  it('rejects a negative or fractional number of days', () => {
    expect(() => addBusinessDays(new Date(), -1)).toThrow(RangeError);
    expect(() => addBusinessDays(new Date(), 1.5)).toThrow(RangeError);
  });
});
