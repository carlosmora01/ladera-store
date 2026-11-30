import { describe, expect, it } from '@jest/globals';

import {
  canonicalJson,
  requestFingerprint,
} from '../../../../src/modules/checkout/application/request-fingerprint.js';
import { NodeHasher } from '../../../../src/shared/adapters/out/node.hasher.js';

describe('canonicalJson', () => {
  it('sorts the keys of every object, however deep', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it('keeps the order of arrays and leaves out undefined properties', () => {
    expect(canonicalJson({ list: [3, 1, 2], gone: undefined, kept: null })).toBe(
      '{"kept":null,"list":[3,1,2]}',
    );
  });
});

describe('requestFingerprint', () => {
  const hasher = new NodeHasher();

  it('is the same for the same body with its keys in another order', () => {
    expect(requestFingerprint(hasher, { a: 1, b: { c: 2, d: 3 } })).toBe(
      requestFingerprint(hasher, { b: { d: 3, c: 2 }, a: 1 }),
    );
  });

  it('changes when any value changes', () => {
    expect(requestFingerprint(hasher, { a: 1 })).not.toBe(requestFingerprint(hasher, { a: 2 }));
  });

  it('is the sha256 of the canonical text', () => {
    expect(requestFingerprint(hasher, { a: 1 })).toBe(hasher.sha256Hex('{"a":1}'));
  });
});
