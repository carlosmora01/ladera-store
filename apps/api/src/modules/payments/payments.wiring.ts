import { SSMClient } from '@aws-sdk/client-ssm';

import type { Clock } from '../../shared/application/ports/clock.port.js';
import type { Hasher } from '../../shared/application/ports/hasher.port.js';
import type { Logger } from '../../shared/application/ports/logger.port.js';
import type { AppConfig } from '../../shared/infrastructure/config/app-config.types.js';
import { FakeGatewayApi } from './adapters/out/gateway/fake-gateway.api.js';
import { HttpGatewayApi } from './adapters/out/gateway/http-gateway.api.js';
import { EnvGatewaySecrets } from './adapters/out/secrets/env-gateway.secrets.js';
import { SsmGatewaySecrets } from './adapters/out/secrets/ssm-gateway.secrets.js';
import type { GatewayApi } from './application/ports/gateway-api.port.js';
import type { GatewaySecrets } from './application/ports/gateway-secrets.port.js';
import type { PaymentResults } from './application/ports/payment-results.port.js';
import { ChargeCard } from './application/use-cases/charge-card.use-case.js';
import { FetchCharge } from './application/use-cases/fetch-charge.use-case.js';
import { FindChargeByReference } from './application/use-cases/find-charge-by-reference.use-case.js';
import { GetAcceptanceTerms } from './application/use-cases/get-acceptance-terms.use-case.js';
import { HandleGatewayEvent } from './application/use-cases/handle-gateway-event.use-case.js';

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

/** La pasarela falsa o la real según `gateway.mode`, y los secretos de `.env` o de SSM. */
export function createPaymentsAdapters(
  gateway: AppConfig['gateway'],
  deps: { readonly clock: Clock; readonly region: string },
): PaymentsAdapters {
  const secrets =
    gateway.secrets.source === 'ssm'
      ? new SsmGatewaySecrets(new SSMClient({ region: deps.region }), gateway.secrets)
      : new EnvGatewaySecrets(gateway.secrets);
  if (gateway.mode === 'fake') return { gatewayApi: new FakeGatewayApi(deps.clock), secrets };
  if (gateway.baseUrl === undefined) throw new Error('PAYMENT_GATEWAY_BASE_URL is required in live mode.');
  if (gateway.publicKey === undefined)
    throw new Error('PAYMENT_GATEWAY_PUBLIC_KEY is required in live mode.');
  return {
    gatewayApi: new HttpGatewayApi({ baseUrl: gateway.baseUrl, publicKey: gateway.publicKey, secrets }),
    secrets,
  };
}

export function buildPaymentsUseCases(
  deps: PaymentsAdapters & {
    readonly hasher: Hasher;
    readonly logger: Logger;
    readonly results: PaymentResults;
    readonly environment: string;
  },
): PaymentsUseCases {
  const { gatewayApi, secrets, hasher, logger, results, environment } = deps;
  return {
    getAcceptanceTerms: new GetAcceptanceTerms(gatewayApi, logger),
    chargeCard: new ChargeCard(gatewayApi, secrets, hasher, logger),
    fetchCharge: new FetchCharge(gatewayApi, logger),
    findChargeByReference: new FindChargeByReference(gatewayApi, logger),
    handleGatewayEvent: new HandleGatewayEvent({ results, secrets, hasher, environment, logger }),
  };
}
