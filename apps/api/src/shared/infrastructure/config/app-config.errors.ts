/** La configuración no es válida. Lista los NOMBRES de las variables, nunca sus valores (pueden ser secretos). */
export class InvalidConfigError extends Error {
  constructor(readonly variables: readonly string[]) {
    super(`Invalid configuration. Check these environment variables: ${variables.join(', ')}.`);
    this.name = 'InvalidConfigError';
  }
}
