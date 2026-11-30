import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';

import type { CartLine, Shortage } from '../domain/cart';
import type { Product } from '../domain/catalog';
import type { LegalTerms, OrderQuery, Quote } from '../domain/checkout';
import type { Transaction } from '../domain/transaction';
import { ConnectionError, GatewayError, StoreApiError, type StoreApiErrorCode } from '../ports/port.errors';
import type { Ports } from '../ports/ports';

/** Lo que los thunks y las consultas reciben por `extraArgument`. */
export interface ThunkExtra {
  ports: Ports;
  now: () => number;
}

/** Un error de un puerto, serializable y sin mensaje. */
export type ApiError =
  | {
      kind: 'api';
      code: StoreApiErrorCode;
      status: number;
      shortages?: Shortage[];
      quote?: Quote;
      field?: string;
      requestId: string | null;
    }
  | { kind: 'connection'; reason: ConnectionError['reason'] }
  | { kind: 'gateway'; reason: GatewayError['reason'] }
  | { kind: 'unexpected' };

export function toApiError(error: unknown): ApiError {
  if (error instanceof StoreApiError) {
    const { shortages, quote, field } = error.details;
    return {
      kind: 'api',
      code: error.code,
      status: error.status,
      ...(shortages ? { shortages } : {}),
      ...(quote ? { quote } : {}),
      ...(field === undefined ? {} : { field }),
      requestId: error.requestId,
    };
  }
  if (error instanceof ConnectionError) return { kind: 'connection', reason: error.reason };
  if (error instanceof GatewayError) return { kind: 'gateway', reason: error.reason };
  return { kind: 'unexpected' };
}

const isThunkExtra = (extra: unknown): extra is ThunkExtra =>
  typeof extra === 'object' && extra !== null && 'ports' in extra;

async function call<T>(
  extra: unknown,
  run: (ports: Ports) => Promise<T>,
): Promise<{ data: T } | { error: ApiError }> {
  try {
    if (!isThunkExtra(extra)) throw new TypeError('The thunk extra argument must be { ports }');
    return { data: await run(extra.ports) };
  } catch (error) {
    return { error: toApiError(error) };
  }
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<ApiError>(),
  tagTypes: ['Product', 'Quote', 'LegalTerms'],
  endpoints: (build) => ({
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
    listProducts: build.query<Product[], void>({
      queryFn: (_arg, { extra, signal }) => call(extra, (ports) => ports.storeApi.listProducts(signal)),
      providesTags: ['Product'],
    }),
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
    getLegalTerms: build.query<LegalTerms, void>({
      queryFn: (_arg, { extra, signal }) =>
        call(extra, (ports) => ports.paymentGateway.getLegalTerms(signal)),
      providesTags: ['LegalTerms'],
      keepUnusedDataFor: 1_800,
    }),
    quoteOrder: build.query<Quote, readonly CartLine[]>({
      queryFn: (lines, { extra, signal }) => call(extra, (ports) => ports.storeApi.quoteOrder(lines, signal)),
      providesTags: ['Quote'],
    }),
    getTransaction: build.query<Transaction, string>({
      queryFn: (transactionId, { extra, signal }) =>
        call(extra, (ports) => ports.storeApi.getTransaction(transactionId, signal)),
    }),
    lookUpTransaction: build.query<Transaction, OrderQuery>({
      queryFn: (query, { extra, signal }) =>
        call(extra, (ports) => ports.storeApi.lookUpTransaction(query, signal)),
    }),
  }),
});
