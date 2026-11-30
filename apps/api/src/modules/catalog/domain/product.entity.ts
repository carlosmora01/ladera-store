import { Money } from '../../../shared/domain/money.value-object.js';
import { isPositiveQuantity } from './stock-line.value-object.js';

export const COFFEE_PROCESSES = ['Lavado', 'Honey', 'Natural', 'Anaeróbico'] as const;
export type CoffeeProcess = (typeof COFFEE_PROCESSES)[number];

/** La foto de la bolsa: una ruta relativa que sirve el frontend. */
export const PRODUCT_IMAGE_PATTERN = /^\/products\/[a-z0-9-]+\.webp$/;

export interface ProductSnapshot {
  readonly id: string;
  readonly name: string;
  readonly region: string;
  readonly origin: string;
  readonly process: CoffeeProcess;
  readonly altitudeMeters: number;
  readonly notes: readonly string[];
  readonly presentationGrams: number;
  readonly lot: string;
  readonly lotSize: number;
  /** Lo disponible para vender: baja al apartar y vuelve si el pago no se aprueba. */
  readonly stock: number;
  readonly priceInCents: number;
  /** `/products/<productId>.webp`. */
  readonly image: string;
  readonly isNewLot: boolean;
  readonly description: string;
  readonly version: number;
}

function copyOf(snapshot: ProductSnapshot): ProductSnapshot {
  return { ...snapshot, notes: [...snapshot.notes] };
}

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
