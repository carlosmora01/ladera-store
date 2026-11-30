const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Expresión para comparar un monto en pesos con lo que muestra la pantalla: `money('136.000')`. */
export function money(amount: string): RegExp {
  return new RegExp(`\\$[\\s\\u00a0]*${escapeRegExp(amount)}(?!\\d)`);
}
