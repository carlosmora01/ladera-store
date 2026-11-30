import type { DynamoWriteBatch } from '../../../../../shared/adapters/out/dynamo.write-batch.js';
import { setAttributes } from '../../../../../shared/infrastructure/dynamodb/item-update.expression.js';
import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import { TRANSACTION_WRITE_TAGS } from '../../../application/ports/transaction-repository.constants.js';
import type { TransactionSnapshot } from '../../../domain/transaction.types.js';
import { transactionKey } from './checkout.keys.js';
import { toTransactionItem } from './transaction.item-mapper.js';

// Conserva `gatewayCheckedAt`, que se escribe aparte.
export function stageVersionedUpdate(
  batch: DynamoWriteBatch,
  snapshot: TransactionSnapshot,
  expectedVersion: number,
): void {
  const item = toTransactionItem(snapshot);
  // Al resolverse, la transacción sale del índice de pendientes.
  const remove = TABLE.gsi1pk in item ? [] : [TABLE.gsi1pk, TABLE.gsi1sk];
  batch.update(transactionKey(snapshot.id), setAttributes(item, { remove }), {
    condition: {
      expression: '#version = :expectedVersion',
      names: { '#version': 'version' },
      values: { ':expectedVersion': expectedVersion },
    },
    tag: TRANSACTION_WRITE_TAGS.version,
  });
}
