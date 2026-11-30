import type { ProductSnapshot } from './product.types.js';

export function copyOf(snapshot: ProductSnapshot): ProductSnapshot {
  return { ...snapshot, notes: [...snapshot.notes] };
}
