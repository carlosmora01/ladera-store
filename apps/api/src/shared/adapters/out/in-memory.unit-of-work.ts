import type { UnitOfWork } from '../../application/ports/unit-of-work.port.js';
import { InMemoryWriteBatch } from './in-memory.write-batch.js';

export class InMemoryUnitOfWork implements UnitOfWork {
  begin(): InMemoryWriteBatch {
    return new InMemoryWriteBatch();
  }
}
