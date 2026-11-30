import { NestFactory } from '@nestjs/core';

import { AppModule } from '../../app.module.js';
import { buildContainer, type Container } from '../../composition/container.js';
import { TOKENS } from '../../composition/tokens.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';

export interface ReconcileSummary {
  readonly checked: number;
  readonly settled: number;
  readonly closed: number;
  readonly alerts: number;
}

export type ReconcileHandler = (event?: unknown) => Promise<ReconcileSummary>;

export interface ReconcileHandlerOptions {
  readonly container?: () => Promise<Container>;
  /** Dónde va la línea de métricas; por omisión, la salida estándar que lee CloudWatch. */
  readonly write?: (line: string) => void;
  readonly now?: () => number;
}

// Transacciones que el barrido revisa como máximo por ronda: se consultan una tras otra, hasta 15 s cada una.
const ROUND_LIMIT = 10;

/** La línea en formato EMF de CloudWatch con el resumen de una ronda, ceros incluidos. */
export function reconcileMetricLine(stage: string, summary: ReconcileSummary, timestamp: number): string {
  return JSON.stringify({
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: 'LaderaStore',
          Dimensions: [['Stage']],
          Metrics: [
            { Name: 'PendingChecked', Unit: 'Count' },
            { Name: 'PendingSettled', Unit: 'Count' },
            { Name: 'PendingAlerts', Unit: 'Count' },
          ],
        },
      ],
    },
    Stage: stage,
    PendingChecked: summary.checked,
    PendingSettled: summary.settled,
    PendingAlerts: summary.alerts,
  });
}

/** La función del barrido: un application context de Nest, sin servidor HTTP, armado una vez por instancia. */
export function createReconcileHandler(options: ReconcileHandlerOptions = {}): ReconcileHandler {
  const container = options.container ?? (() => buildContainer(loadAppConfig(process.env)));
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? Date.now;
  let booting: Promise<{ stage: string; checkout: Container['checkout'] }> | undefined;

  const boot = async () => {
    const built = await container();
    // Nest 12 declara sus opciones como clase, pero solo tienen campos opcionales: un literal es válido.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
    const app = await NestFactory.createApplicationContext(AppModule.register(built), {
      logger: false,
      abortOnError: false,
    });
    return { stage: built.config.stage, checkout: app.get<Container['checkout']>(TOKENS.checkout) };
  };

  // El evento del programador no lleva nada que haga falta: puede llegar vacío.
  return async () => {
    booting ??= boot().catch((error: unknown) => {
      booting = undefined;
      throw error;
    });
    const { stage, checkout } = await booting;
    const result = await checkout.reconcilePendingTransactions.execute({ limit: ROUND_LIMIT });
    // El barrido no tiene errores de negocio: su único carril es el Ok.
    const summary = result.ok ? result.value : { checked: 0, settled: 0, closed: 0, alerts: 0 };
    write(reconcileMetricLine(stage, summary, now()));
    return summary;
  };
}

export const handler: ReconcileHandler = createReconcileHandler();
