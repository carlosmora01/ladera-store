import { describe, expect, it } from '@jest/globals';

import { DynamoUnitOfWork } from '../../../../src/shared/adapters/out/dynamo.unit-of-work.js';
import { InMemoryUnitOfWork } from '../../../../src/shared/adapters/out/in-memory.unit-of-work.js';
import { asInMemoryBatch } from '../../../../src/shared/adapters/out/in-memory-write-batch.cast.js';
import { createDocumentClient } from '../../../../src/shared/infrastructure/dynamodb/dynamo.client.js';
import { describeUnitOfWorkContract, type UnitOfWorkFixture } from './unit-of-work.contract.js';

interface Counter {
  readonly id: string;
  readonly value: number;
}
interface NamedRecord {
  readonly id: string;
  readonly name: string;
}

// Dos «tablas» en memoria y las escrituras de ejemplo del contrato.
function inMemoryFixture(): UnitOfWorkFixture {
  const counters = new Map<string, Counter>();
  const records = new Map<string, NamedRecord>();

  return {
    unitOfWork: new InMemoryUnitOfWork(),
    putCounter: (id, value) => {
      counters.set(id, { id, value });
      return Promise.resolve();
    },
    readCounter: (id) => Promise.resolve(counters.get(id)?.value ?? null),
    putRecord: (id, name) => {
      records.set(id, { id, name });
      return Promise.resolve();
    },
    readRecord: (id) => Promise.resolve(records.get(id)?.name ?? null),
    stageTake(batch, counterId, amount, tag) {
      asInMemoryBatch(batch).stage({
        key: { PK: `COUNTER#${counterId}`, SK: 'COUNTER' },
        tag,
        check: () => {
          const counter = counters.get(counterId);
          if (counter === undefined) return null;
          return counter.value >= amount ? 'ok' : { ...counter };
        },
        apply: () => {
          const counter = counters.get(counterId);
          if (counter !== undefined) counters.set(counterId, { ...counter, value: counter.value - amount });
        },
      });
    },
    stageCreate(batch, recordId, name, tag) {
      asInMemoryBatch(batch).stage({
        key: { PK: `RECORD#${recordId}`, SK: 'RECORD' },
        tag,
        check: () => {
          const record = records.get(recordId);
          return record === undefined ? 'ok' : { ...record };
        },
        apply: () => records.set(recordId, { id: recordId, name }),
      });
    },
    underContention: (work) => work(),
  };
}

describeUnitOfWorkContract('InMemoryUnitOfWork', inMemoryFixture);

describe('InMemoryUnitOfWork', () => {
  it('reports a copy of the current item, not the stored one', async () => {
    const stored = { id: 'counter', value: 0 };
    const batch = asInMemoryBatch(new InMemoryUnitOfWork().begin());
    batch.stage({
      key: { PK: 'COUNTER#c', SK: 'COUNTER' },
      tag: 'stock',
      check: () => stored,
      apply: () => undefined,
    });

    const result = await batch.commit();
    stored.value = 7;

    expect(result).toEqual({
      ok: false,
      error: { conflicts: [{ tag: 'stock', current: { id: 'counter', value: 0 } }] },
    });
  });

  it('refuses to stage once commit was called, even before it settles', async () => {
    const batch = asInMemoryBatch(new InMemoryUnitOfWork().begin());
    const committing = batch.commit();

    expect(() => {
      batch.stage({
        key: { PK: 'LATE', SK: 'LATE' },
        tag: 'late',
        check: () => 'ok',
        apply: () => undefined,
      });
    }).toThrow('already committed');
    await committing;
  });

  it('refuses two writes on the same key in one batch, as DynamoDB does', async () => {
    const batch = asInMemoryBatch(new InMemoryUnitOfWork().begin());
    const applied: string[] = [];
    batch.stage({
      key: { PK: 'A', SK: 'A' },
      tag: 'first',
      check: () => 'ok',
      apply: () => applied.push('first'),
    });

    expect(() => {
      batch.stage({
        key: { PK: 'A', SK: 'A' },
        tag: 'second',
        check: () => 'ok',
        apply: () => applied.push('second'),
      });
    }).toThrow('same key');
    expect(await batch.commit()).toEqual({ ok: true, value: undefined });
    expect(applied).toEqual(['first']);
  });

  it('does not put the key in the error: it can hold personal data', () => {
    const batch = asInMemoryBatch(new InMemoryUnitOfWork().begin());
    batch.stage({
      key: { PK: 'CUSTOMER#ana@example.com', SK: 'CUSTOMER' },
      tag: 'customer',
      check: () => 'ok',
      apply: () => undefined,
    });

    expect(() => {
      batch.stage({
        key: { PK: 'CUSTOMER#ana@example.com', SK: 'CUSTOMER' },
        tag: 'customer',
        check: () => 'ok',
        apply: () => undefined,
      });
    }).toThrow(/^(?!.*ana@example.com).*$/);
  });

  it('asInMemoryBatch refuses a batch from another unit of work', () => {
    const client = createDocumentClient({ region: 'us-east-1', endpoint: 'http://127.0.0.1:8000' });
    const dynamoBatch = new DynamoUnitOfWork(client, 'any-table').begin();

    expect(() => asInMemoryBatch(dynamoBatch)).toThrow('Expected an in-memory write batch');
    client.destroy();
  });
});
