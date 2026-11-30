import { setTimeout as delay } from 'node:timers/promises';

import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import type { UnitOfWork } from '../../application/ports/unit-of-work.port.js';
import type { DynamoUnitOfWorkOptions } from './dynamo-unit-of-work.types.js';
import { DynamoWriteBatch } from './dynamo.write-batch.js';

export class DynamoUnitOfWork implements UnitOfWork {
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
    options: DynamoUnitOfWorkOptions = {},
  ) {
    this.sleep = options.sleep ?? ((ms) => delay(ms));
    this.random = options.random ?? Math.random;
  }

  begin(): DynamoWriteBatch {
    return new DynamoWriteBatch(this.client, this.tableName, this.sleep, this.random);
  }
}
