import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';

import type { WriteConflict } from '../../application/ports/unit-of-work.port.js';
import type { Condition } from '../../infrastructure/dynamodb/table.types.js';

/** Con `condition`, `tag` es obligatorio: nombra el conflicto. */
export interface WriteOptions {
  readonly condition?: Condition;
  readonly tag?: string;
}

export type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export interface StagedWrite {
  readonly request: TransactItem;
  readonly tag: string | undefined;
}

export type Conflicts = WriteConflict['conflicts'][number][];
