import { createHash } from 'node:crypto';

import { describe, expect, it } from '@jest/globals';

import { NodeHasher } from '../../../../src/shared/adapters/out/node.hasher.js';

describe('NodeHasher', () => {
  const hasher = new NodeHasher();

  it('computes the SHA-256 of a text as lowercase hex', () => {
    // Vector propio con un secreto evidentemente falso.
    expect(hasher.sha256Hex('LAD-7K2Q9DXM4P32790000COPintegrity-secret-for-tests')).toBe(
      '3a573697495ec1e6862e106f68f2f9918516db568c474caefb1987d19d3bf99f',
    );
  });

  it('hashes the UTF-8 bytes of the text', () => {
    const text = 'café';

    expect(hasher.sha256Hex(text)).toBe(createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex'));
  });

  it('compares equal texts as equal', () => {
    expect(hasher.safeEqual('3a5736', '3a5736')).toBe(true);
  });

  it('compares different texts of the same length as different', () => {
    expect(hasher.safeEqual('3a5736', '3a5737')).toBe(false);
  });

  it('answers false for texts of different length', () => {
    expect(hasher.safeEqual('3a5736', '3a57369')).toBe(false);
    expect(hasher.safeEqual('', 'a')).toBe(false);
  });

  it('answers false, without throwing, for texts with the same characters but different bytes', () => {
    // La e ocupa 1 byte y la e con tilde 2: misma cantidad de caracteres, distinta de bytes.
    expect(hasher.safeEqual('e', 'é')).toBe(false);
  });
});
