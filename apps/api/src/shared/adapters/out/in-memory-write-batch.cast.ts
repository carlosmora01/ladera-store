import type { WriteBatch } from '../../application/ports/unit-of-work.port.js';
import { InMemoryWriteBatch } from './in-memory.write-batch.js';

/** El lote como lote en memoria, para que un repositorio en memoria prepare sus escrituras. */
export function asInMemoryBatch(batch: WriteBatch): InMemoryWriteBatch {
  if (batch instanceof InMemoryWriteBatch) return batch;
  throw new TypeError(
    `Expected an in-memory write batch, got ${batch.constructor.name}: in-memory repositories only work with InMemoryUnitOfWork.`,
  );
}
