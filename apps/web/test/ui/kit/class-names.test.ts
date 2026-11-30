import { describe, expect, it } from '@jest/globals';

import { cx } from '../../../src/ui/kit/class-names';

describe('cx', () => {
  it('joins truthy class names with one space', () => {
    expect(cx('card', 'card-active', 'wide')).toBe('card card-active wide');
  });

  it('ignores false, null, undefined and empty strings', () => {
    expect(cx('card', false, null, undefined, '', 'wide')).toBe('card wide');
    expect(cx(false, null, undefined, '')).toBe('');
  });
});
