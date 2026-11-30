import { describe, expect, it } from '@jest/globals';

import { RandomReferenceGenerator } from '../../../../../../src/modules/checkout/adapters/out/references/random-reference.generator.js';
import { Reference } from '../../../../../../src/modules/checkout/domain/reference.value-object.js';
import { REFERENCE_ALPHABET } from '../../../../../../src/modules/checkout/domain/reference.constants.js';

describe('RandomReferenceGenerator', () => {
  it('produces references with the format of Reference', () => {
    const generator = new RandomReferenceGenerator();

    for (let count = 0; count < 200; count += 1) {
      expect(Reference.parse(generator.next()).ok).toBe(true);
    }
  });

  it('does not repeat itself', () => {
    const generator = new RandomReferenceGenerator();

    const references = new Set(Array.from({ length: 1_000 }, () => generator.next()));

    expect(references.size).toBe(1_000);
  });

  it('draws each symbol from the alphabet by the number its source gives', () => {
    const picks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 31];
    const generator = new RandomReferenceGenerator((maximum) => {
      expect(maximum).toBe(REFERENCE_ALPHABET.length);
      return picks.shift() ?? 0;
    });

    expect(generator.next()).toBe('LAD-012345678Z');
  });
});
