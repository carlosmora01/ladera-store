import { isDeepStrictEqual } from 'node:util';

import { TABLE } from '../../infrastructure/dynamodb/table.constants.js';
import type { Condition, Expression, Key } from '../../infrastructure/dynamodb/table.types.js';

export function keyOf(item: Readonly<Record<string, unknown>>): Key {
  const pk = item[TABLE.pk];
  const sk = item[TABLE.sk];
  if (typeof pk !== 'string' || typeof sk !== 'string')
    throw new Error(`An item needs string ${TABLE.pk} and ${TABLE.sk} attributes.`);
  return { [TABLE.pk]: pk, [TABLE.sk]: sk };
}

// Solo PK y SK: con otros atributos DynamoDB rechaza la llave.
export function keyOnly(key: Key): Key {
  return { [TABLE.pk]: key[TABLE.pk], [TABLE.sk]: key[TABLE.sk] };
}

export function guardOf(condition: Condition | undefined) {
  if (condition === undefined) return {};
  return {
    ConditionExpression: condition.expression,
    ReturnValuesOnConditionCheckFailure: 'ALL_OLD' as const,
  };
}

// Une los marcadores de la actualización y de la condición en los mapas únicos que pide DynamoDB.
export function placeholdersOf(expressions: readonly (Expression | undefined)[]) {
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  for (const expression of expressions) {
    mergeInto(names, expression?.names);
    mergeInto(values, expression?.values);
  }
  // DynamoDB rechaza los mapas vacíos.
  return {
    ...(Object.keys(names).length > 0 ? { ExpressionAttributeNames: names } : {}),
    ...(Object.keys(values).length > 0 ? { ExpressionAttributeValues: values } : {}),
  };
}

function mergeInto<V>(target: Record<string, V>, source: Readonly<Record<string, V>> | undefined): void {
  for (const [placeholder, value] of Object.entries(source ?? {})) {
    if (Object.hasOwn(target, placeholder) && !isDeepStrictEqual(target[placeholder], value))
      throw new Error(`The placeholder ${placeholder} means different things in one write.`);
    target[placeholder] = value;
  }
}
