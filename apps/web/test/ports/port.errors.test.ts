import { describe, expect, it } from '@jest/globals';

import {
  ConnectionError,
  GatewayError,
  StoreApiError,
  toStoreApiErrorCode,
  type StoreApiErrorCode,
} from '../../src/ports/port.errors';

describe('toStoreApiErrorCode', () => {
  it('knows every code of the API', () => {
    const codes: StoreApiErrorCode[] = [
      'OUT_OF_STOCK',
      'AMOUNT_MISMATCH',
      'PRODUCT_NOT_FOUND',
      'INVALID_ORDER',
      'VALIDATION_FAILED',
      'IDEMPOTENCY_KEY_REUSED',
      'IDEMPOTENCY_KEY_REQUIRED',
      'TRANSACTION_NOT_FOUND',
      'UNKNOWN',
    ];
    for (const code of codes) {
      expect(toStoreApiErrorCode(code)).toBe(code);
    }
  });

  it('turns anything else into UNKNOWN', () => {
    expect(toStoreApiErrorCode('SOMETHING_NEW')).toBe('UNKNOWN');
    expect(toStoreApiErrorCode('out_of_stock')).toBe('UNKNOWN');
    expect(toStoreApiErrorCode('')).toBe('UNKNOWN');
  });
});

describe('StoreApiError', () => {
  it('is an Error with its name, code, status, details and requestId', () => {
    const shortages = [{ productId: 'geisha-narino', available: 1 }];
    const error = new StoreApiError('OUT_OF_STOCK', 409, { shortages }, 'req-1');

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(StoreApiError);
    expect(error.name).toBe('StoreApiError');
    expect(error.code).toBe('OUT_OF_STOCK');
    expect(error.status).toBe(409);
    expect(error.details).toEqual({ shortages });
    expect(error.requestId).toBe('req-1');
  });

  it('has empty details and no requestId by default', () => {
    const error = new StoreApiError('UNKNOWN', 500);
    expect(error.details).toEqual({});
    expect(error.requestId).toBeNull();
  });

  it('puts only the code and the status in the message', () => {
    const error = new StoreApiError('VALIDATION_FAILED', 400, { field: 'customer.email' }, 'req-2');
    expect(error.message).toBe('Store API error VALIDATION_FAILED (400)');
  });
});

describe('ConnectionError', () => {
  it('is an Error with its name and reason', () => {
    for (const reason of ['network', 'timeout', 'invalid-response'] as const) {
      const error = new ConnectionError(reason);
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(ConnectionError);
      expect(error.name).toBe('ConnectionError');
      expect(error.reason).toBe(reason);
      expect(error.message).toBe(`Connection failure: ${reason}`);
    }
  });
});

describe('GatewayError', () => {
  it('is an Error with its name and reason', () => {
    for (const reason of ['rejected', 'network', 'timeout', 'invalid-response'] as const) {
      const error = new GatewayError(reason);
      expect(error).toBeInstanceOf(Error);
      expect(error).toBeInstanceOf(GatewayError);
      expect(error.name).toBe('GatewayError');
      expect(error.reason).toBe(reason);
      expect(error.message).toBe(`Payment gateway failure: ${reason}`);
    }
  });
});
