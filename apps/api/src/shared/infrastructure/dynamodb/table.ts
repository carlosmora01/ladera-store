import type { CreateTableCommandInput } from '@aws-sdk/client-dynamodb';

export const TABLE = {
  pk: 'PK',
  sk: 'SK',
  gsi1: 'GSI1',
  gsi1pk: 'GSI1PK',
  gsi1sk: 'GSI1SK',
  ttl: 'expiresAt',
} as const;

/** La llave primaria de un ítem. */
export type Key = Readonly<Record<typeof TABLE.pk | typeof TABLE.sk, string>>;

/** Un ítem tal como se escribe o se lee. */
export type Item = Record<string, unknown>;

/** Una expresión de DynamoDB con sus marcadores: `#nombre` para atributos y `:valor` para valores. */
export interface Expression {
  readonly expression: string;
  readonly names?: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
}
export type Condition = Expression;
export type UpdateSpec = Expression;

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
