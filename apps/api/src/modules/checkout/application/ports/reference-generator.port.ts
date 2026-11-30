export interface ReferenceGenerator {
  /** Una referencia nueva, con el formato de `Reference`. */
  next(): string;
}
