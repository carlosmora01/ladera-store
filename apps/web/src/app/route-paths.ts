/** Las rutas que se dibujan encima de una página. */
export const OVERLAY_PATHS = ['/carrito', '/pago/datos', '/pago/resumen'] as const;

export const PAGE_PATHS = {
  catalog: '/',
  product: '/cafes/:productId',
  order: '/pedido',
  payment: '/pago/:transactionId',
} as const;

/** Todos los patrones de la SPA; ninguno termina en un segmento con punto (CloudFront). */
export const ROUTE_PATTERNS: readonly string[] = [...Object.values(PAGE_PATHS), ...OVERLAY_PATHS, '*'];

export const isOverlayPath = (pathname: string): boolean => OVERLAY_PATHS.some((path) => path === pathname);

export const productPath = (productId: string): string => `/cafes/${productId}`;
export const paymentPath = (transactionId: string): string => `/pago/${transactionId}`;
