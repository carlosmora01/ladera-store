import type { Key } from '../../infrastructure/dynamodb/table.types.js';

/** `check` da `'ok'` o el ítem actual (`null` si no existe); `apply` corre solo si todas dan `'ok'`. */
export interface InMemoryWrite {
  /** El ítem que toca: un lote no puede tocar el mismo dos veces. */
  readonly key: Key;
  readonly tag: string;
  readonly check: () => Readonly<Record<string, unknown>> | null | 'ok';
  readonly apply: () => void;
}
