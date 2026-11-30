import { err, ok, type Result } from '../../domain/result.js';
import type { WriteBatch, WriteConflict } from '../../application/ports/unit-of-work.port.js';
import { TABLE } from '../../infrastructure/dynamodb/table.constants.js';
import { alreadyCommitted } from './in-memory-write-batch.errors.js';
import type { InMemoryWrite } from './in-memory-write-batch.types.js';

export class InMemoryWriteBatch implements WriteBatch {
  private readonly writes: InMemoryWrite[] = [];
  private readonly keys = new Set<string>();
  private committed = false;

  stage(write: InMemoryWrite): void {
    this.ensureOpen();
    // El mensaje lleva la etiqueta, no la llave.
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
