import { createFakePaymentGateway } from '../adapters/fake/fake-payment-gateway.adapter';
import { createFakeStoreApi } from '../adapters/fake/fake-store-api.adapter';
import { createHttpPaymentGateway } from '../adapters/gateway/http-payment-gateway.adapter';
import type { FetchLike } from '../adapters/http/fetch-json';
import { createHttpStoreApi } from '../adapters/http/http-store-api.adapter';
import type { WebConfig } from '../config/web-config';
import type { KeyValueStorage } from '../ports/key-value-storage.port';
import type { Ports } from '../ports/ports';

/** Arma los puertos con los adaptadores que pide la configuración: reales o dobles en el navegador. */
export function buildPorts(
  config: WebConfig,
  deps: { fetch: FetchLike; storage: KeyValueStorage; now: () => number },
): Ports {
  const { storeApi, paymentGateway } = config;
  return {
    storeApi:
      storeApi.kind === 'http'
        ? createHttpStoreApi({ baseUrl: storeApi.baseUrl, fetch: deps.fetch })
        : createFakeStoreApi({ storage: deps.storage, now: deps.now }),
    paymentGateway:
      paymentGateway.kind === 'http'
        ? createHttpPaymentGateway({
            baseUrl: paymentGateway.baseUrl,
            publicKey: paymentGateway.publicKey,
            fetch: deps.fetch,
            now: deps.now,
          })
        : createFakePaymentGateway({ now: deps.now }),
  };
}
