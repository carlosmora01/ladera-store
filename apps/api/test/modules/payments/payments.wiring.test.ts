import { describe, expect, it } from '@jest/globals';

import { FakeGatewayApi } from '../../../src/modules/payments/adapters/out/gateway/fake-gateway.api.js';
import { HttpGatewayApi } from '../../../src/modules/payments/adapters/out/gateway/http-gateway.api.js';
import { EnvGatewaySecrets } from '../../../src/modules/payments/adapters/out/secrets/env-gateway.secrets.js';
import { SsmGatewaySecrets } from '../../../src/modules/payments/adapters/out/secrets/ssm-gateway.secrets.js';
import { ChargeCard } from '../../../src/modules/payments/application/use-cases/charge-card.use-case.js';
import { FetchCharge } from '../../../src/modules/payments/application/use-cases/fetch-charge.use-case.js';
import { FindChargeByReference } from '../../../src/modules/payments/application/use-cases/find-charge-by-reference.use-case.js';
import { HandleGatewayEvent } from '../../../src/modules/payments/application/use-cases/handle-gateway-event.use-case.js';
import {
  buildPaymentsUseCases,
  createPaymentsAdapters,
} from '../../../src/modules/payments/payments.wiring.js';
import { NodeHasher } from '../../../src/shared/adapters/out/node.hasher.js';
import { loadAppConfig } from '../../../src/shared/infrastructure/config/load-app-config.js';
import { FixedClock } from '../../support/fixed.clock.js';
import { MemoryLogger } from '../../support/memory.logger.js';

const deps = { clock: new FixedClock(), region: 'us-east-1' };

describe('payments wiring', () => {
  it('uses the fake gateway with the configured secrets in fake mode', () => {
    const adapters = createPaymentsAdapters(loadAppConfig({}).gateway, deps);

    expect(adapters.gatewayApi).toBeInstanceOf(FakeGatewayApi);
    expect(adapters.secrets).toBeInstanceOf(EnvGatewaySecrets);
  });

  it('uses the HTTP gateway with SSM secrets in live mode with an ssm source', () => {
    const config = loadAppConfig({
      PAYMENT_GATEWAY_MODE: 'live',
      PAYMENT_GATEWAY_BASE_URL: 'https://gateway.example.test/v1',
      PAYMENT_GATEWAY_PUBLIC_KEY: 'public-key-for-tests',
      PAYMENT_GATEWAY_SECRETS_SOURCE: 'ssm',
      PAYMENT_GATEWAY_PRIVATE_KEY_PARAM: '/ladera/dev/gateway/private-key',
      PAYMENT_GATEWAY_INTEGRITY_SECRET_PARAM: '/ladera/dev/gateway/integrity-secret',
      PAYMENT_GATEWAY_EVENTS_SECRET_PARAM: '/ladera/dev/gateway/events-secret',
    });

    const adapters = createPaymentsAdapters(config.gateway, deps);

    expect(adapters.gatewayApi).toBeInstanceOf(HttpGatewayApi);
    expect(adapters.secrets).toBeInstanceOf(SsmGatewaySecrets);
  });

  it('refuses live mode without a base URL', () => {
    const { gateway } = loadAppConfig({});

    expect(() => createPaymentsAdapters({ ...gateway, mode: 'live' }, deps)).toThrow(
      'PAYMENT_GATEWAY_BASE_URL',
    );
  });

  it('refuses live mode without a public key', () => {
    const { gateway } = loadAppConfig({});

    expect(() =>
      createPaymentsAdapters({ ...gateway, mode: 'live', baseUrl: 'https://gateway.example.test/v1' }, deps),
    ).toThrow('PAYMENT_GATEWAY_PUBLIC_KEY');
  });

  it('builds the five use cases of the module', () => {
    const useCases = buildPaymentsUseCases({
      ...createPaymentsAdapters(loadAppConfig({}).gateway, deps),
      hasher: new NodeHasher(),
      logger: new MemoryLogger(),
      results: { settle: () => Promise.resolve({ found: true }) },
      environment: 'test',
    });

    expect(useCases.chargeCard).toBeInstanceOf(ChargeCard);
    expect(useCases.fetchCharge).toBeInstanceOf(FetchCharge);
    expect(useCases.findChargeByReference).toBeInstanceOf(FindChargeByReference);
    expect(useCases.handleGatewayEvent).toBeInstanceOf(HandleGatewayEvent);
  });
});
