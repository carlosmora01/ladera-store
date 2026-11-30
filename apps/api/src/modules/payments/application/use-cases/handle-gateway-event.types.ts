import type { Hasher } from '../../../../shared/application/ports/hasher.port.js';
import type { Logger } from '../../../../shared/application/ports/logger.port.js';
import type { GatewaySecrets } from '../ports/gateway-secrets.port.js';
import type { PaymentResults } from '../ports/payment-results.port.js';

export interface HandleGatewayEventDeps {
  readonly results: PaymentResults;
  readonly secrets: GatewaySecrets;
  readonly hasher: Hasher;
  /** El ambiente de la pasarela configurado; los avisos de otro se ignoran. */
  readonly environment: string;
  readonly logger: Logger;
}

export interface Handled {
  handled: boolean;
}
