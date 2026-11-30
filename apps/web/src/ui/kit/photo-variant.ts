/** `/products/x.webp` -> `/products/x-640.webp`: la misma foto en un tamaño que no pesa de más. */
export const photoVariant = (image: string, size: 192 | 640): string =>
  image.replace(/\.webp$/, `-${size}.webp`);
