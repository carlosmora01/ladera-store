import type { DeliverySnapshot } from './delivery.types.js';

// Copia las fechas.
export function copyDeliverySnapshot(snapshot: DeliverySnapshot): DeliverySnapshot {
  return {
    ...snapshot,
    approvedAt: new Date(snapshot.approvedAt),
    estimatedFrom: new Date(snapshot.estimatedFrom),
    estimatedTo: new Date(snapshot.estimatedTo),
    updatedAt: new Date(snapshot.updatedAt),
  };
}
