import type { CoffeeProcess, Product } from '../../domain/product.entity.js';

export interface ProductView {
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
  readonly stock: number;
  readonly price: { readonly amountInCents: number; readonly currency: 'COP' };
  readonly palette: { readonly color: string; readonly colorDeep: string };
  readonly isNewLot: boolean;
  readonly description: string;
}

export function toProductView(product: Product): ProductView {
  const snapshot = product.toSnapshot();
  return {
    id: snapshot.id,
    name: snapshot.name,
    region: snapshot.region,
    origin: snapshot.origin,
    process: snapshot.process,
    altitudeMeters: snapshot.altitudeMeters,
    notes: snapshot.notes,
    presentationGrams: snapshot.presentationGrams,
    lot: snapshot.lot,
    lotSize: snapshot.lotSize,
    stock: snapshot.stock,
    price: { amountInCents: product.price.amountInCents, currency: product.price.currency },
    palette: snapshot.palette,
    isNewLot: snapshot.isNewLot,
    description: snapshot.description,
  };
}
