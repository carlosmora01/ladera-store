import type { TABLE } from './table.constants.js';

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
