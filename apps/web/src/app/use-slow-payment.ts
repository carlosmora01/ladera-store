import { useEffect, useReducer } from 'react';

import { PAYMENT_TIMING } from '../store/listeners/payment-watcher.listener';

/** `true` cuando un pago pendiente lleva `slowAfterMs` o más desde `startedAt`; sin `startedAt`, desde el primer render. */
export function useSlowPayment(input: {
  startedAt: number | null;
  pending: boolean;
  slowAfterMs?: number;
  now?: () => number;
}): boolean {
  const { startedAt, pending, slowAfterMs = PAYMENT_TIMING.slowAfterMs, now = Date.now } = input;
  const [, recheck] = useReducer((tick: number) => tick + 1, 0);
  const remainingMs = startedAt === null ? 0 : startedAt + slowAfterMs - now();

  // Vuelve a renderizar al cumplirse el tiempo.
  useEffect(() => {
    if (!pending || remainingMs <= 0) return;
    const timer = setTimeout(recheck, remainingMs);
    return () => {
      clearTimeout(timer);
    };
  }, [pending, remainingMs]);

  return pending && remainingMs <= 0;
}
