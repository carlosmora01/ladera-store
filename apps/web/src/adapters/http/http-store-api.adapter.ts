import type { z } from 'zod';

import type { CartLine } from '../../domain/cart';
import { ConnectionError } from '../../ports/port.errors';
import type { StoreApi } from '../../ports/store-api.port';
import {
  legalTermsSchema,
  ownerTransactionSchema,
  productListSchema,
  publicTransactionSchema,
  quoteSchema,
} from './api.schemas';
import { toOwnerTransaction, toProduct, toPublicTransaction, toQuote, toStoreApiError } from './api.mappers';
import { fetchJson, type FetchLike } from './fetch-json';

const DEFAULT_TIMEOUTS = { defaultMs: 10_000, placeOrderMs: 20_000 };

interface Call {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs: number;
  signal?: AbortSignal;
}

export function createHttpStoreApi(options: {
  baseUrl: string;
  fetch: FetchLike;
  timeouts?: { defaultMs: number; placeOrderMs: number };
}): StoreApi {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const { defaultMs, placeOrderMs } = options.timeouts ?? DEFAULT_TIMEOUTS;

  /** Pide, valida un 2xx con el esquema y convierte los errores. */
  async function send<T>(
    schema: z.ZodType<T>,
    call: Call,
  ): Promise<{ data: T; status: number; headers: Headers }> {
    const hasBody = call.body !== undefined;
    const { status, headers, body } = await fetchJson(options.fetch, `${baseUrl}${call.path}`, {
      method: call.method,
      headers: {
        Accept: 'application/json',
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...call.headers,
      },
      ...(hasBody ? { body: JSON.stringify(call.body) } : {}),
      cache: 'no-store',
      credentials: 'same-origin',
      signal: call.signal,
      timeoutMs: call.timeoutMs,
    });
    if (status < 200 || status >= 300) throw toStoreApiError(status, body);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ConnectionError('invalid-response');
    return { data: parsed.data, status, headers };
  }

  const items = (lines: readonly CartLine[]) =>
    lines.map(({ productId, quantity }) => ({ productId, quantity }));

  return {
    async listProducts(signal) {
      const { data } = await send(productListSchema, {
        method: 'GET',
        path: '/products',
        timeoutMs: defaultMs,
        signal,
      });
      return data.map(toProduct);
    },

    async getLegalTerms(signal) {
      const { data } = await send(legalTermsSchema, {
        method: 'GET',
        path: '/checkout/terms',
        timeoutMs: defaultMs,
        signal,
      });
      return data;
    },

    async quoteOrder(lines, signal) {
      const { data } = await send(quoteSchema, {
        method: 'POST',
        path: '/checkout/quotes',
        body: { items: items(lines) },
        timeoutMs: defaultMs,
        signal,
      });
      return toQuote(data);
    },

    async placeOrder(request, idempotencyKey, signal) {
      const { data, status, headers } = await send(ownerTransactionSchema, {
        method: 'POST',
        path: '/transactions',
        body: request,
        headers: { 'Idempotency-Key': idempotencyKey },
        timeoutMs: placeOrderMs,
        signal,
      });
      return {
        transaction: toOwnerTransaction(data),
        replayed: status === 200 && headers.get('Idempotent-Replayed') === 'true',
      };
    },

    async getTransaction(transactionId, signal) {
      const { data } = await send(publicTransactionSchema, {
        method: 'GET',
        path: `/transactions/${encodeURIComponent(transactionId)}`,
        timeoutMs: defaultMs,
        signal,
      });
      return toPublicTransaction(data);
    },

    async lookUpTransaction(query, signal) {
      const { data } = await send(ownerTransactionSchema, {
        method: 'POST',
        path: '/transactions/lookup',
        body: { reference: query.reference, email: query.email },
        timeoutMs: defaultMs,
        signal,
      });
      return toOwnerTransaction(data);
    },
  };
}
