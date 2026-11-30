import type { PaymentGateway } from './payment-gateway.port';
import type { StoreApi } from './store-api.port';

export interface Ports {
  storeApi: StoreApi;
  paymentGateway: PaymentGateway;
}
