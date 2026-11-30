import type { DynamoWriteBatch } from '../../../../src/shared/adapters/out/dynamo.unit-of-work.js';

export const counterKey = (id: string) => ({ PK: `COUNTER#${id}`, SK: 'COUNTER' });
export const recordKey = (id: string) => ({ PK: `RECORD#${id}`, SK: 'RECORD' });

// `value` es palabra reservada de DynamoDB: va con marcador.
export function stageTake(batch: DynamoWriteBatch, counterId: string, amount: number, tag: string): void {
  const placeholders = { names: { '#value': 'value' }, values: { ':amount': amount } };
  batch.update(
    counterKey(counterId),
    { expression: 'SET #value = #value - :amount', ...placeholders },
    { condition: { expression: '#value >= :amount', ...placeholders }, tag },
  );
}
