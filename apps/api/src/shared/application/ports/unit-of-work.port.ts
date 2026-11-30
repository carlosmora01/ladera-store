import type { Result } from '../../domain/result.js';

/** Las escrituras cuya condición falló, en orden: su etiqueta y el ítem actual (`null` si no existía). */
export interface WriteConflict {
  readonly conflicts: readonly {
    readonly tag: string;
    readonly current: Readonly<Record<string, unknown>> | null;
  }[];
}

/** Todo o nada, una sola vez: una condición fallida da `err`; una falla de infraestructura, rechazo. */
export interface WriteBatch {
  commit(): Promise<Result<void, WriteConflict>>;
}

export interface UnitOfWork {
  begin(): WriteBatch;
}
