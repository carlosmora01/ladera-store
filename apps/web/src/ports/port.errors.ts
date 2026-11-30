import type { CardField } from '../domain/card';
import type { Shortage } from '../domain/cart';
import type { Quote } from '../domain/checkout';

export type StoreApiErrorCode =
  | 'OUT_OF_STOCK'
  | 'AMOUNT_MISMATCH'
  | 'PRODUCT_NOT_FOUND'
  | 'INVALID_ORDER'
  | 'VALIDATION_FAILED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'TRANSACTION_NOT_FOUND'
  | 'PAYMENT_GATEWAY_UNAVAILABLE'
  | 'UNKNOWN';

const STORE_API_ERROR_CODES: readonly StoreApiErrorCode[] = [
  'OUT_OF_STOCK',
  'AMOUNT_MISMATCH',
  'PRODUCT_NOT_FOUND',
  'INVALID_ORDER',
  'VALIDATION_FAILED',
  'IDEMPOTENCY_KEY_REUSED',
  'IDEMPOTENCY_KEY_REQUIRED',
  'TRANSACTION_NOT_FOUND',
  'PAYMENT_GATEWAY_UNAVAILABLE',
  'UNKNOWN',
];

export const toStoreApiErrorCode = (raw: string): StoreApiErrorCode =>
  STORE_API_ERROR_CODES.find((code) => code === raw) ?? 'UNKNOWN';

export interface StoreApiErrorDetails {
  shortages?: Shortage[];
  quote?: Quote;
  field?: string;
}

export class StoreApiError extends Error {
  override readonly name = 'StoreApiError';

  constructor(
    readonly code: StoreApiErrorCode,
    readonly status: number,
    readonly details: StoreApiErrorDetails = {},
    readonly requestId: string | null = null,
  ) {
    super(`Store API error ${code} (${status})`);
  }
}

export class ConnectionError extends Error {
  override readonly name = 'ConnectionError';

  constructor(readonly reason: 'network' | 'timeout' | 'invalid-response') {
    super(`Connection failure: ${reason}`);
  }
}

export class GatewayError extends Error {
  override readonly name = 'GatewayError';

  constructor(
    readonly reason: 'rejected' | 'network' | 'timeout' | 'invalid-response',
    readonly field?: CardField,
  ) {
    super(`Payment gateway failure: ${reason}`);
  }
}
