/** Las rutas que un `transaction.updated` tiene que incluir entre sus propiedades firmadas. */
export const REQUIRED_SIGNED_PROPERTIES = ['transaction.id', 'transaction.status'] as const;
