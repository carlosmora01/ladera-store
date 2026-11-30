// La entrega de un pedido pagado, con una ventana estimada de 2 a 4 días hábiles.
import { addBusinessDays } from './business-days.js';
import { DELIVERY_WINDOW } from './checkout.constants.js';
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
    return new Delivery(copyOf(snapshot));
  }

  /** Cancela la entrega (la transacción se anuló). Cancelar dos veces no cambia nada. */
  cancel(now: Date): Delivery {
    if (this.state.status === 'CANCELLED') return this;
    return new Delivery({ ...this.state, status: 'CANCELLED', updatedAt: new Date(now) });
  }

  toSnapshot(): DeliverySnapshot {
    return copyOf(this.state);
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

// Copia las fechas.
function copyOf(snapshot: DeliverySnapshot): DeliverySnapshot {
  return {
    ...snapshot,
    approvedAt: new Date(snapshot.approvedAt),
    estimatedFrom: new Date(snapshot.estimatedFrom),
    estimatedTo: new Date(snapshot.estimatedTo),
    updatedAt: new Date(snapshot.updatedAt),
  };
}
