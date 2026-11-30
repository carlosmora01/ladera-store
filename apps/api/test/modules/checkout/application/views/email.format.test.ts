import { describe, expect, it } from '@jest/globals';

import { maskEmail } from '../../../../../src/modules/checkout/application/views/email.format.js';

describe('maskEmail', () => {
  it('keeps the first letter and the domain', () => {
    expect(maskEmail('ana@example.com')).toBe('a***@example.com');
    expect(maskEmail('camila.rojas@example.org')).toBe('c***@example.org');
  });

  it('masks a one-letter name the same way', () => {
    expect(maskEmail('a@example.com')).toBe('a***@example.com');
  });
});
