import { jest } from '@jest/globals';

import { FAKE_CATALOG } from '../../src/adapters/fake/fake-catalog.seed';
import type { LegalTerms, Quote } from '../../src/domain/checkout';
import type { PaymentGateway } from '../../src/ports/payment-gateway.port';
import type { Ports } from '../../src/ports/ports';
import type { StoreApi } from '../../src/ports/store-api.port';
import { makeCardSummary, makeTransaction } from './transaction-fixtures';

export const STUB_QUOTE: Quote = {
  lines: [
    {
      productId: 'pink-bourbon-huila',
      name: 'Pink Bourbon',
      quantity: 2,
      unitPriceInCents: 6_800_000,
      lineTotalInCents: 13_600_000,
    },
  ],
  bags: 2,
  productsInCents: 13_600_000,
  vatInCents: 2_584_000,
  baseFeeInCents: 290_000,
  deliveryFeeInCents: 900_000,
  totalInCents: 17_374_000,
};

export const STUB_LEGAL_TERMS: LegalTerms = {
  endUserPolicy: {
    token: 'fake-end-user-policy',
    permalink: 'https://example.com/legal/reglamento-de-prueba.pdf',
  },
  personalDataAuth: {
    token: 'fake-personal-data-auth',
    permalink: 'https://example.com/legal/datos-personales-de-prueba.pdf',
  },
};

export type StubStoreApi = { [Method in keyof StoreApi]: jest.Mock<StoreApi[Method]> };
export type StubPaymentGateway = { [Method in keyof PaymentGateway]: jest.Mock<PaymentGateway[Method]> };

export type StubPorts = ReturnType<typeof makeStubPorts>;

/** Puertos con `jest.fn` y valores por defecto: cada prueba cambia solo lo que le importa. */
export function makeStubPorts(): {
  storeApi: StubStoreApi;
  paymentGateway: StubPaymentGateway;
  ports: Ports;
} {
  const storeApi: StubStoreApi = {
    listProducts: jest.fn<StoreApi['listProducts']>().mockResolvedValue([...FAKE_CATALOG]),
    getLegalTerms: jest.fn<StoreApi['getLegalTerms']>().mockResolvedValue(STUB_LEGAL_TERMS),
    quoteOrder: jest.fn<StoreApi['quoteOrder']>().mockResolvedValue(STUB_QUOTE),
    placeOrder: jest
      .fn<StoreApi['placeOrder']>()
      .mockResolvedValue({ transaction: makeTransaction(), replayed: false }),
    getTransaction: jest.fn<StoreApi['getTransaction']>().mockResolvedValue(makeTransaction()),
    lookUpTransaction: jest.fn<StoreApi['lookUpTransaction']>().mockResolvedValue(makeTransaction()),
  };
  const paymentGateway: StubPaymentGateway = {
    tokenizeCard: jest.fn<PaymentGateway['tokenizeCard']>().mockResolvedValue(makeCardSummary()),
  };
  return { storeApi, paymentGateway, ports: { storeApi, paymentGateway } };
}
