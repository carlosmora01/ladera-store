// La entrega de un pedido pagado, con una ventana estimada de 2 a 4 días hábiles.
import { addBusinessDays } from './business-days.js';
import { DELIVERY_WINDOW } from './checkout.constants.js';
import { copyDeliverySnapshot } from './delivery.mapper.js';
import type { DeliverySnapshot, DeliveryStatus } from './delivery.types.js';
import type { ShippingAddress } from './shipping-address.value-object.js';

export class Delivery {
  private constructor(private readonly state: DeliverySnapshot) {}

  static schedule(input: {
    id: string;
    transactionId: string;
    address: ShippingAddress;
    approvedAt: Date;
    status: 'PREPARING' | 'ON_HOLD';
  }): Delivery {
    return new Delivery({
      id: input.id,
      transactionId: input.transactionId,
      status: input.status,
      address: input.address,
      approvedAt: new Date(input.approvedAt),
      estimatedFrom: addBusinessDays(input.approvedAt, DELIVERY_WINDOW.fromBusinessDays),
      estimatedTo: addBusinessDays(input.approvedAt, DELIVERY_WINDOW.toBusinessDays),
      updatedAt: new Date(input.approvedAt),
    });
  }

  static restore(snapshot: DeliverySnapshot): Delivery {
    return new Delivery(copyDeliverySnapshot(snapshot));
  }

  /** Cancela la entrega (la transacción se anuló). Cancelar dos veces no cambia nada. */
  cancel(now: Date): Delivery {
    if (this.state.status === 'CANCELLED') return this;
    return new Delivery({ ...this.state, status: 'CANCELLED', updatedAt: new Date(now) });
  }

  toSnapshot(): DeliverySnapshot {
    return copyDeliverySnapshot(this.state);
  }

  get id(): string {
    return this.state.id;
  }

  get transactionId(): string {
    return this.state.transactionId;
  }

  get status(): DeliveryStatus {
    return this.state.status;
  }

  get address(): ShippingAddress {
    return this.state.address;
  }
}
