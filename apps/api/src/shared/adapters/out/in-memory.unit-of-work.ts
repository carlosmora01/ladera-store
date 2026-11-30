import { err, ok, type Result } from '../../domain/result.js';
import type { UnitOfWork, WriteBatch, WriteConflict } from '../../application/ports/unit-of-work.port.js';
import { TABLE, type Key } from '../../infrastructure/dynamodb/table.js';

/** `check` da `'ok'` o el ítem actual (`null` si no existe); `apply` corre solo si todas dan `'ok'`. */
export interface InMemoryWrite {
  /** El ítem que toca: un lote no puede tocar el mismo dos veces. */
  readonly key: Key;
  readonly tag: string;
  readonly check: () => Readonly<Record<string, unknown>> | null | 'ok';
  readonly apply: () => void;
}

export class InMemoryWriteBatch implements WriteBatch {
  private readonly writes: InMemoryWrite[] = [];
  private readonly keys = new Set<string>();
  private committed = false;

  stage(write: InMemoryWrite): void {
    this.ensureOpen();
    // Como DynamoDB: la llave puede llevar datos personales, así que no va en el mensaje.
    const id = JSON.stringify([write.key[TABLE.pk], write.key[TABLE.sk]]);
    if (this.keys.has(id))
      throw new Error(`A write batch cannot touch the same key twice (tag: ${write.tag}).`);
    this.keys.add(id);
    this.writes.push(write);
  }

  commit(): Promise<Result<void, WriteConflict>> {
    // Se cierra al llamar: lo que se prepare después no entra.
    const wasOpen = !this.committed;
    this.committed = true;
    // En una microtarea: cualquier fallo llega como rechazo.
    return Promise.resolve().then(() => {
      if (!wasOpen) throw alreadyCommitted();
      return this.checkAndApply();
    });
  }

  // Sin ceder el hilo entre evaluar y aplicar: ningún otro lote se cuela.
  private checkAndApply(): Result<void, WriteConflict> {
    const conflicts: WriteConflict['conflicts'][number][] = [];
    for (const write of this.writes) {
      const current = write.check();
      // Copia: el conflicto muestra el ítem como estaba.
      if (current !== 'ok') conflicts.push({ tag: write.tag, current: structuredClone(current) });
    }
    if (conflicts.length > 0) return err({ conflicts });

    for (const write of this.writes) write.apply();
    return ok(undefined);
  }

  private ensureOpen(): void {
    if (this.committed) throw alreadyCommitted();
  }
}

function alreadyCommitted(): Error {
  return new Error('This write batch was already committed: begin a new one.');
}

export class InMemoryUnitOfWork implements UnitOfWork {
  begin(): InMemoryWriteBatch {
    return new InMemoryWriteBatch();
  }
}

/** El lote como lote en memoria, para que un repositorio en memoria prepare sus escrituras. */
export function asInMemoryBatch(batch: WriteBatch): InMemoryWriteBatch {
  if (batch instanceof InMemoryWriteBatch) return batch;
  throw new TypeError(
    `Expected an in-memory write batch, got ${batch.constructor.name}: in-memory repositories only work with InMemoryUnitOfWork.`,
  );
}
