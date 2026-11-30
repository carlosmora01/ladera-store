import { z } from 'zod';

// Sin `new Function`: la CSP no admite `unsafe-eval`. Se importa antes que cualquier esquema.
z.config({ jitless: true });
