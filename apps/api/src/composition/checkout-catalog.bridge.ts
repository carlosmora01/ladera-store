import type { CatalogUseCases } from '../modules/catalog/catalog.wiring.types.js';
import type { ProductCatalog } from '../modules/checkout/application/ports/product-catalog.port.js';
import type { StockReservations } from '../modules/checkout/application/ports/stock-reservations.port.js';
import { unlessBroken } from './stock-result.assertion.js';

/** Lo que `checkout` necesita saber de los cafés, a partir del caso de uso de `catalog`. */
export function productCatalogOver(catalog: CatalogUseCases): ProductCatalog {
  return {
    async findByIds(ids) {
      const found = await catalog.findProducts.execute({ productIds: ids });
      if (!found.ok) throw new Error('Finding products cannot fail.');
      return found.value.map((product) => ({
        productId: product.id,
        name: product.name,
        priceInCents: product.price.amountInCents,
        stock: product.stock,
      }));
    },
  };
}

/** `checkout` ya validó las líneas: que `catalog` las rechace significa que se rompió una regla. */
export function stockReservationsOver(catalog: CatalogUseCases): StockReservations {
  return {
    stageReserve: (batch, lines) => {
      unlessBroken(catalog.reserveStock.execute(batch, lines));
    },
    stageRelease: (batch, lines) => {
      unlessBroken(catalog.releaseStock.execute(batch, lines));
    },
  };
}
