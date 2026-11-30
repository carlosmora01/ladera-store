import { Money } from '../../../shared/domain/money.value-object.js';
import { PRODUCT_IMAGE_PATTERN } from './catalog.constants.js';
import { copyOf } from './product-snapshot.mapper.js';
import type { ProductSnapshot } from './product.types.js';
import { isPositiveQuantity } from './stock-line.rules.js';

/** Un café del catálogo: los datos de su lote, su precio y su stock. */
export class Product {
  private constructor(private readonly snapshot: ProductSnapshot) {}

  static restore(snapshot: ProductSnapshot): Product {
    if (!Number.isSafeInteger(snapshot.stock) || snapshot.stock < 0)
      throw new RangeError(`Stock must be a non-negative whole number, got ${String(snapshot.stock)}`);
    // Lanza si el precio no es un entero de centavos válido.
    Money.ofCents(snapshot.priceInCents);
    if (!PRODUCT_IMAGE_PATTERN.test(snapshot.image))
      throw new RangeError('A product photo must be a /products/<name>.webp path.');
    return new Product(copyOf(snapshot));
  }

  get id(): string {
    return this.snapshot.id;
  }

  get stock(): number {
    return this.snapshot.stock;
  }

  get price(): Money {
    return Money.ofCents(this.snapshot.priceInCents);
  }

  canSupply(quantity: number): boolean {
    return isPositiveQuantity(quantity) && quantity <= this.snapshot.stock;
  }

  toSnapshot(): ProductSnapshot {
    return copyOf(this.snapshot);
  }
}
