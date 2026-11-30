import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react';

import { toLookupState } from '../../src/app/order-lookup-state';
import { useSlowPayment } from '../../src/app/use-slow-payment';
import { StoreApiError } from '../../src/ports/port.errors';
import { toApiError } from '../../src/store/api';
import { PAYMENT_TIMING } from '../../src/store/listeners/payment-watcher.listener';
import { makeTransaction } from '../support/transaction-fixtures';

afterEach(() => {
  jest.useRealTimers();
});

describe('useSlowPayment', () => {
  it('turns true when a pending payment reaches slowAfterMs, and not before', () => {
    jest.useFakeTimers();
    const startedAt = Date.now();
    const { result } = renderHook(() => useSlowPayment({ startedAt, pending: true, now: Date.now }));
    expect(result.current).toBe(false);

    act(() => {
      jest.advanceTimersByTime(PAYMENT_TIMING.slowAfterMs - 1);
    });
    expect(result.current).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
  });

  it('takes the threshold from slowAfterMs when it is given', () => {
    jest.useFakeTimers();
    const startedAt = Date.now();
    const { result } = renderHook(() =>
      useSlowPayment({ startedAt, pending: true, slowAfterMs: 2_000, now: Date.now }),
    );

    act(() => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current).toBe(true);
  });

  it('is slow from the first render when the start is unknown, and never when nothing is pending', () => {
    expect(renderHook(() => useSlowPayment({ startedAt: null, pending: true })).result.current).toBe(true);
    expect(renderHook(() => useSlowPayment({ startedAt: null, pending: false })).result.current).toBe(false);
    expect(
      renderHook(() => useSlowPayment({ startedAt: Date.now() - 60_000, pending: false })).result.current,
    ).toBe(false);
  });

  it('is slow at once for a payment that started long ago', () => {
    const { result } = renderHook(() => useSlowPayment({ startedAt: Date.now() - 20_000, pending: true }));

    expect(result.current).toBe(true);
  });
});

describe('toLookupState', () => {
  const found = makeTransaction({ status: 'PENDING' });

  it('is idle without a query', () => {
    expect(toLookupState(false, { currentData: undefined, isFetching: false })).toEqual({ kind: 'idle' });
    expect(toLookupState(false, { currentData: found, isFetching: true })).toEqual({ kind: 'idle' });
  });

  it('is loading only for a search that has no data yet', () => {
    expect(toLookupState(true, { currentData: undefined, isFetching: true })).toEqual({ kind: 'loading' });
    expect(toLookupState(true, { currentData: undefined, isFetching: false })).toEqual({ kind: 'idle' });
  });

  it('keeps the order found while it is refreshed, even if the refresh fails', () => {
    const polling = { currentData: found, isFetching: true };
    expect(toLookupState(true, polling)).toEqual({ kind: 'found', transaction: found });
    const failing = { currentData: found, isFetching: false, error: toApiError(new Error('x')) };
    expect(toLookupState(true, failing)).toEqual({ kind: 'found', transaction: found });
  });

  it('tells a missing or malformed order from a failure', () => {
    const notFound = toApiError(new StoreApiError('TRANSACTION_NOT_FOUND', 404));
    expect(toLookupState(true, { currentData: undefined, isFetching: false, error: notFound })).toEqual({
      kind: 'missing',
    });
    const malformed = toApiError(new StoreApiError('VALIDATION_FAILED', 400));
    expect(toLookupState(true, { currentData: undefined, isFetching: false, error: malformed })).toEqual({
      kind: 'missing',
    });
    const broken = toApiError(new StoreApiError('UNKNOWN', 500));
    expect(toLookupState(true, { currentData: undefined, isFetching: false, error: broken })).toEqual({
      kind: 'error',
    });
  });
});
