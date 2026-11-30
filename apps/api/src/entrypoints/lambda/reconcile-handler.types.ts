import type { Container } from '../../composition/container.types.js';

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
