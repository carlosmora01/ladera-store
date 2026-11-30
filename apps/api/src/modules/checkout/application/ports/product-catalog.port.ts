import type { CatalogItem } from '../../domain/quote.value-object.js';

export interface ProductCatalog {
  /** Los que existen; ignora los demás. */
  findByIds(ids: readonly string[]): Promise<CatalogItem[]>;
}
