import type { ShippingAddress } from './shipping-address.value-object.js';

export type DeliveryStatus = 'PREPARING' | 'ON_HOLD' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface DeliverySnapshot {
  readonly id: string;
  readonly transactionId: string;
  readonly status: DeliveryStatus;
  readonly address: ShippingAddress;
  readonly approvedAt: Date;
  readonly estimatedFrom: Date;
  readonly estimatedTo: Date;
  readonly updatedAt: Date;
}
