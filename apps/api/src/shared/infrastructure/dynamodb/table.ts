import type { CreateTableCommandInput } from '@aws-sdk/client-dynamodb';

import { TABLE } from './table.constants.js';

/** Bajo demanda, con `GSI1` proyectando el ítem completo. El TTL se activa aparte. */
export function createTableInput(tableName: string): CreateTableCommandInput {
  return {
    TableName: tableName,
    BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [TABLE.pk, TABLE.sk, TABLE.gsi1pk, TABLE.gsi1sk].map((name) => ({
      AttributeName: name,
      AttributeType: 'S',
    })),
    KeySchema: [
      { AttributeName: TABLE.pk, KeyType: 'HASH' },
      { AttributeName: TABLE.sk, KeyType: 'RANGE' },
    ],
    GlobalSecondaryIndexes: [
      {
        IndexName: TABLE.gsi1,
        KeySchema: [
          { AttributeName: TABLE.gsi1pk, KeyType: 'HASH' },
          { AttributeName: TABLE.gsi1sk, KeyType: 'RANGE' },
        ],
        Projection: { ProjectionType: 'ALL' },
      },
    ],
  };
}
