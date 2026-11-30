import type { CatalogItem } from '../../domain/quote.types.js';

export interface ProductCatalog {
  /** Los que existen; ignora los demás. */
  findByIds(ids: readonly string[]): Promise<CatalogItem[]>;
}
