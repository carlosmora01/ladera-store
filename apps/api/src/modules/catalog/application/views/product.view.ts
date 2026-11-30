import type { Product } from '../../domain/product.entity.js';
import type { ProductView } from './product.view.types.js';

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
    image: snapshot.image,
    isNewLot: snapshot.isNewLot,
    description: snapshot.description,
  };
}
