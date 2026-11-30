import { describe, expect, it } from '@jest/globals';

import { newIdempotencyKey } from '../../src/domain/ids';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newIdempotencyKey', () => {
  it('builds an exact UUID v4 from fixed bytes, with the version and the variant set', () => {
    const bytes = Uint8Array.from([
      0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff,
    ]);
    expect(newIdempotencyKey(() => bytes)).toBe('00112233-4455-4677-8899-aabbccddeeff');
  });

  it('keeps the version and the variant at the extremes', () => {
    expect(newIdempotencyKey(() => new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000');
    expect(newIdempotencyKey(() => new Uint8Array(16).fill(0xff))).toBe(
      'ffffffff-ffff-4fff-bfff-ffffffffffff',
    );
  });

  it('asks for 16 bytes', () => {
    const lengths: number[] = [];
    newIdempotencyKey((length) => {
      lengths.push(length);
      return new Uint8Array(length);
    });
    expect(lengths).toEqual([16]);
  });

  it('rejects a source that gives another number of bytes', () => {
    expect(() => newIdempotencyKey(() => new Uint8Array(8))).toThrow(RangeError);
  });

  it('uses crypto.getRandomValues by default', () => {
    const first = newIdempotencyKey();
    const second = newIdempotencyKey();
    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(first).not.toBe(second);
  });
});
