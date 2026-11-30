import type { UpdateSpec } from '../../adapters/out/dynamo.unit-of-work.js';
import { TABLE, type Item } from './table.js';

/** Un `SET` con todos los atributos del ítem (menos la llave); `keepFirst` conserva el valor ya guardado. */
export function setAttributes(
  item: Item,
  options: { keepFirst?: readonly string[]; remove?: readonly string[] } = {},
): UpdateSpec {
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const assignments = Object.entries(item)
    .filter(([attribute]) => attribute !== TABLE.pk && attribute !== TABLE.sk)
    .map(([attribute, value], index) => {
      names[`#a${String(index)}`] = attribute;
      values[`:v${String(index)}`] = value;
      const target = `#a${String(index)}`;
      const source = `:v${String(index)}`;
      return options.keepFirst?.includes(attribute)
        ? `${target} = if_not_exists(${target}, ${source})`
        : `${target} = ${source}`;
    });
  const removals = (options.remove ?? []).map((attribute, index) => {
    names[`#r${String(index)}`] = attribute;
    return `#r${String(index)}`;
  });
  const remove = removals.length > 0 ? ` REMOVE ${removals.join(', ')}` : '';
  return { expression: `SET ${assignments.join(', ')}${remove}`, names, values };
}
