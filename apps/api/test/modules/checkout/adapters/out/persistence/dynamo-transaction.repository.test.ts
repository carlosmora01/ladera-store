import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { describe, expect, it } from '@jest/globals';

import { DynamoTransactionRepository } from '../../../../../../src/modules/checkout/adapters/out/persistence/dynamo-transaction.repository.js';
import { InMemoryUnitOfWork } from '../../../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { BASE_TIME, aPlacedTransaction, anIdempotency } from './persistence.fixtures.js';

// Un cliente que falla: sin DynamoDB, solo el camino de errores del repositorio.
const failingClient = {
  send: () => Promise.reject(new Error('DynamoDB is down')),
} as unknown as DynamoDBDocumentClient;

describe('DynamoTransactionRepository', () => {
  const repository = new DynamoTransactionRepository(failingClient, 'orders');

  it('lets infrastructure failures out of claimGatewayCheck instead of answering false', async () => {
    await expect(repository.claimGatewayCheck('tx-1', BASE_TIME, 5_000)).rejects.toThrow('DynamoDB is down');
  });

  it('lets infrastructure failures out of the reads', async () => {
    await expect(repository.findById('tx-1')).rejects.toThrow('DynamoDB is down');
    await expect(repository.findIdempotency('key', BASE_TIME)).rejects.toThrow('DynamoDB is down');
    await expect(repository.listPending(BASE_TIME, 10)).rejects.toThrow('DynamoDB is down');
  });

  it('only stages writes on a DynamoDB batch', () => {
    const transaction = aPlacedTransaction();

    expect(() => {
      repository.stagePlacement(new InMemoryUnitOfWork().begin(), {
        transaction,
        idempotency: anIdempotency(transaction),
      });
    }).toThrow(TypeError);
  });
});
