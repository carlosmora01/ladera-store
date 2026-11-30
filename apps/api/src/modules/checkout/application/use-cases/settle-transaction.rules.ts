import type { WriteConflict } from '../../../../shared/application/ports/unit-of-work.port.js';
import { TRANSACTION_WRITE_TAGS } from '../ports/transaction-repository.constants.js';

/** `stale` si otra escritura cambió la transacción; cualquier otro conflicto no debería pasar. */
export function staleOrThrow(conflict: WriteConflict): 'stale' {
  const tags = conflict.conflicts.map(({ tag }) => tag);
  if (tags.includes(TRANSACTION_WRITE_TAGS.version)) return 'stale';
  throw new Error(`Unexpected write conflict: ${tags.join(', ')}`);
}
