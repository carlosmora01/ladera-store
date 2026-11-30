import type { WriteBatch } from '../../application/ports/unit-of-work.port.js';
import { DynamoWriteBatch } from './dynamo.write-batch.js';

/** El lote como lote de DynamoDB, para que un repositorio de DynamoDB prepare sus escrituras. */
export function asDynamoBatch(batch: WriteBatch): DynamoWriteBatch {
  if (batch instanceof DynamoWriteBatch) return batch;
  throw new TypeError(
    `Expected a DynamoDB write batch, got ${batch.constructor.name}: DynamoDB repositories only work with DynamoUnitOfWork.`,
  );
}
