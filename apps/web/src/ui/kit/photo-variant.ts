/** `/products/x.webp` -> `/products/x-640.webp`. */
export const photoVariant = (image: string, size: 192 | 640): string =>
  image.replace(/\.webp$/, `-${size}.webp`);
