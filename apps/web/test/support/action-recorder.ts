import type { Middleware, UnknownAction } from '@reduxjs/toolkit';

/** El único dato de tarjeta que se busca en las pruebas. El CVC no puede aparecer dentro de un id. */
export const CARD_DATA = { number: '4242424242424242', cvc: '731' } as const;

const FORBIDDEN_KEYS = new Set(['cvc', 'cvv', 'number', 'cardNumber', 'pan']);
const onlyDigits = (text: string): string => text.replace(/\D/g, '');

/** Dónde aparece el número de tarjeta o el CVC dentro de `value` (en las claves, o como valor exacto). */
export function findCardData(value: unknown, card: { number: string; cvc: string }, path = '$'): string[] {
  if (typeof value === 'string') {
    const hasNumber = onlyDigits(value).includes(card.number);
    return hasNumber || value === card.cvc ? [path] : [];
  }
  if (typeof value === 'number') return String(value) === card.cvc ? [path] : [];
  if (Array.isArray(value)) {
    return value.flatMap((item: unknown, index) => findCardData(item, card, `${path}[${index}]`));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => [
      ...(FORBIDDEN_KEYS.has(key) ? [`${path}.${key}`] : []),
      ...findCardData(inner, card, `${path}.${key}`),
    ]);
  }
  return [];
}

/** Anota cada acción que pasa por el store. */
export function makeActionRecorder() {
  const actions: UnknownAction[] = [];
  const middleware: Middleware = () => (next) => (action) => {
    if (typeof action === 'object' && action !== null && 'type' in action) {
      actions.push(structuredCopy(action));
    }
    return next(action);
  };
  return {
    actions,
    middleware,
    types: (): string[] => actions.map((action) => action.type),
    count: (type: string): number => actions.filter((action) => action.type === type).length,
  };
}

function structuredCopy(action: object): UnknownAction {
  const copy: unknown = JSON.parse(JSON.stringify(action));
  return typeof copy === 'object' && copy !== null && 'type' in copy && typeof copy.type === 'string'
    ? { ...copy, type: copy.type }
    : { type: 'unrecordable' };
}

/** Todo lo que el almacenamiento guardó, ya como datos. */
export function parsedStorage(dump: Record<string, string>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dump).map(([key, text]): [string, unknown] => {
      try {
        const parsed: unknown = JSON.parse(text);
        return [key, parsed];
      } catch {
        return [key, text];
      }
    }),
  );
}
