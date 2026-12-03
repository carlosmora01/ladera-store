import { describe, expect, it } from '@jest/globals';

import { canonicalJson, fingerprintOf } from '../../src/domain/fingerprint';

const body = {
  items: [{ productId: 'pink-bourbon-huila', quantity: 2 }],
  expectedTotalInCents: 17_374_000,
  customer: { fullName: 'Ana Gómez', email: 'ana@example.com', phone: '3112345678' },
};

describe('canonicalJson', () => {
  it('sorts keys at every level', () => {
    expect(canonicalJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[{"y":2,"z":1}]},"b":1}',
    );
  });

  it('keeps the order of an array and writes primitives like JSON', () => {
    expect(canonicalJson([3, 1, 2])).toBe('[3,1,2]');
    expect(canonicalJson('texto "con" comillas')).toBe('"texto \\"con\\" comillas"');
    expect(canonicalJson(null)).toBe('null');
  });

  it('leaves out the keys without a value, as JSON does', () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe('fingerprintOf', () => {
  it('is the same for the same body in another key order', () => {
    const reordered = {
      customer: { phone: '3112345678', email: 'ana@example.com', fullName: 'Ana Gómez' },
      expectedTotalInCents: 17_374_000,
      items: [{ quantity: 2, productId: 'pink-bourbon-huila' }],
    };
    expect(fingerprintOf(reordered)).toBe(fingerprintOf(body));
  });

  it('changes with another quantity', () => {
    const other = { ...body, items: [{ productId: 'pink-bourbon-huila', quantity: 3 }] };
    expect(fingerprintOf(other)).not.toBe(fingerprintOf(body));
  });

  it('changes with another total, another order of lines or another accent', () => {
    const lines = [
      { productId: 'a', quantity: 1 },
      { productId: 'b', quantity: 2 },
    ];
    expect(fingerprintOf({ ...body, expectedTotalInCents: 14_790_001 })).not.toBe(fingerprintOf(body));
    expect(fingerprintOf({ items: lines })).not.toBe(fingerprintOf({ items: [...lines].reverse() }));
    expect(fingerprintOf({ name: 'Gomez' })).not.toBe(fingerprintOf({ name: 'Gómez' }));
  });

  it('is a short hexadecimal text, not the body', () => {
    const fingerprint = fingerprintOf(body);
    expect(fingerprint).toMatch(/^[0-9a-f]{14}$/);
    expect(fingerprintOf(body)).toBe(fingerprint);
  });
});
