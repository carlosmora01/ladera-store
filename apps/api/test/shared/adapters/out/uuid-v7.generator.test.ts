import { describe, expect, it } from '@jest/globals';

import { UuidV7Generator } from '../../../../src/shared/adapters/out/uuid-v7.generator.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('UuidV7Generator', () => {
  it('generates version 7 UUIDs in increasing order across 1000 consecutive ids', () => {
    const generator = new UuidV7Generator();

    const ids = Array.from({ length: 1000 }, () => generator.next());

    expect(ids.every((id) => UUID_V7.test(id))).toBe(true);
    expect(ids).toEqual([...ids].sort());
    expect(new Set(ids).size).toBe(1000);
  });
});
