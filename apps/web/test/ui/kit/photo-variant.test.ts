import { describe, expect, it } from '@jest/globals';

import { photoVariant } from '../../../src/ui/kit/photo-variant';

describe('photoVariant', () => {
  it('names the 640 and 192 versions of a photo', () => {
    expect(photoVariant('/products/geisha-narino.webp', 640)).toBe('/products/geisha-narino-640.webp');
    expect(photoVariant('/products/geisha-narino.webp', 192)).toBe('/products/geisha-narino-192.webp');
  });

  it('leaves alone what is not a webp', () => {
    expect(photoVariant('/products/geisha.png', 192)).toBe('/products/geisha.png');
  });
});
