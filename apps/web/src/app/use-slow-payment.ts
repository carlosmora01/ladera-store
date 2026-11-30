import { useEffect, useReducer } from 'react';

import { PAYMENT_TIMING } from '../store/listeners/payment-watcher.listener';

/**
 * `true` cuando un pago pendiente lleva `slowAfterMs` o más desde `startedAt`. Sin `startedAt` (el pago de otra
 * persona) es lento desde el primer render.
 */
export function useSlowPayment(input: {
  startedAt: number | null;
  pending: boolean;
  slowAfterMs?: number;
  now?: () => number;
}): boolean {
  const { startedAt, pending, slowAfterMs = PAYMENT_TIMING.slowAfterMs, now = Date.now } = input;
  const [, recheck] = useReducer((tick: number) => tick + 1, 0);
  const remainingMs = startedAt === null ? 0 : startedAt + slowAfterMs - now();

  // Un nuevo render al cumplirse el tiempo; entre tanto, cada render vuelve a medir.
  useEffect(() => {
    if (!pending || remainingMs <= 0) return;
    const timer = setTimeout(recheck, remainingMs);
    return () => {
      clearTimeout(timer);
    };
  }, [pending, remainingMs]);

  return pending && remainingMs <= 0;
}
