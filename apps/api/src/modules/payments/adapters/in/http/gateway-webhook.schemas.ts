import { z } from 'zod';

/** La respuesta es siempre la misma: la pasarela solo necesita saber que el aviso llegó. */
export const receivedSchema = z.strictObject({ received: z.literal(true) });
