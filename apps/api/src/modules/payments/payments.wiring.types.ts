import type { GatewayApi } from './application/ports/gateway-api.port.js';
import type { GatewaySecrets } from './application/ports/gateway-secrets.port.js';
import type { ChargeCard } from './application/use-cases/charge-card.use-case.js';
import type { FetchCharge } from './application/use-cases/fetch-charge.use-case.js';
import type { GetAcceptanceTerms } from './application/use-cases/get-acceptance-terms.use-case.js';
import type { FindChargeByReference } from './application/use-cases/find-charge-by-reference.use-case.js';
import type { HandleGatewayEvent } from './application/use-cases/handle-gateway-event.use-case.js';

export interface PaymentsAdapters {
  readonly gatewayApi: GatewayApi;
  readonly secrets: GatewaySecrets;
}

export interface PaymentsUseCases {
  readonly getAcceptanceTerms: GetAcceptanceTerms;
  readonly chargeCard: ChargeCard;
  readonly fetchCharge: FetchCharge;
  readonly findChargeByReference: FindChargeByReference;
  readonly handleGatewayEvent: HandleGatewayEvent;
}
