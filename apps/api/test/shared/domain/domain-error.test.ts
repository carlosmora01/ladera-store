import { describe, expect, it } from '@jest/globals';

import { domainError } from '../../../src/shared/domain/domain-error.js';

describe('domainError', () => {
  it('keeps code, kind, message and details', () => {
    const error = domainError('PRODUCT_NOT_FOUND', 'not_found', 'El producto no existe.', {
      productId: 'p-1',
    });

    expect(error).toEqual({
      code: 'PRODUCT_NOT_FOUND',
      kind: 'not_found',
      message: 'El producto no existe.',
      details: { productId: 'p-1' },
    });
  });

  it('omits details when there are none', () => {
    const error = domainError('OUT_OF_STOCK', 'conflict', 'Sin existencias.');

    expect(error).toEqual({ code: 'OUT_OF_STOCK', kind: 'conflict', message: 'Sin existencias.' });
    expect('details' in error).toBe(false);
  });

  it('keeps the literal type of the code', () => {
    const error = domainError('INVALID_SIGNATURE', 'unauthorized', 'Firma inválida.');
    const code: 'INVALID_SIGNATURE' = error.code;

    expect(code).toBe('INVALID_SIGNATURE');
  });
});
