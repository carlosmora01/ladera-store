import { describe, expect, it } from '@jest/globals';

import { maskEmail } from '../../../../../src/modules/checkout/application/views/transaction.view.js';

describe('maskEmail', () => {
  it('keeps the first letter and the domain', () => {
    expect(maskEmail('ana@correo.com')).toBe('a***@correo.com');
    expect(maskEmail('carlos.mora@empresa.co')).toBe('c***@empresa.co');
  });

  it('masks a one-letter name the same way', () => {
    expect(maskEmail('a@correo.com')).toBe('a***@correo.com');
  });
});
