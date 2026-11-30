export interface DynamoUnitOfWorkOptions {
  /** Espera entre reintentos. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Azar para la espera, en [0, 1). */
  readonly random?: () => number;
}
