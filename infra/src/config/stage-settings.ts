import { RetentionDays } from 'aws-cdk-lib/aws-logs';

import type { Stage } from './names.js';

export interface ThrottleSettings {
  /** Peticiones por segundo. */
  readonly rateLimit: number;
  readonly burstLimit: number;
}

export interface StageSettings {
  readonly logRetention: RetentionDays;
  readonly tableDeletionProtection: boolean;
  readonly terminationProtection: boolean;
  /** Límite de todas las rutas del API. */
  readonly apiThrottle: ThrottleSettings;
  /** Límite de las rutas de `SENSITIVE_ROUTES`. */
  readonly sensitiveRouteThrottle: ThrottleSettings;
}

// Lo que cambia entre etapas es solo la retención y las protecciones de borrado.
export const STAGE_SETTINGS: Readonly<Record<Stage, StageSettings>> = {
  dev: {
    logRetention: RetentionDays.TWO_WEEKS,
    tableDeletionProtection: false,
    terminationProtection: false,
    apiThrottle: { rateLimit: 10, burstLimit: 20 },
    sensitiveRouteThrottle: { rateLimit: 2, burstLimit: 5 },
  },
  prod: {
    logRetention: RetentionDays.ONE_MONTH,
    tableDeletionProtection: true,
    terminationProtection: true,
    apiThrottle: { rateLimit: 10, burstLimit: 20 },
    sensitiveRouteThrottle: { rateLimit: 2, burstLimit: 5 },
  },
};

// Rutas que crean o consultan pagos: tienen su propio límite, más bajo.
export const SENSITIVE_ROUTES = ['POST /api/v1/transactions', 'POST /api/v1/transactions/lookup'] as const;
