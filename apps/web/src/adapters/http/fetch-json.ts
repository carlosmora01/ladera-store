import { ConnectionError } from '../../ports/port.errors';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Pide JSON con tiempo límite; con `allowInvalidBody`, un cuerpo que no es JSON queda `undefined`. */
export async function fetchJson(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit & { timeoutMs: number; allowInvalidBody?: boolean },
): Promise<{ status: number; headers: Headers; body: unknown }> {
  const { timeoutMs, allowInvalidBody = false, signal: callerSignal, ...requestInit } = init;
  const controller = new AbortController();
  const timeout = { reached: false };
  const timer = setTimeout(() => {
    timeout.reached = true;
    controller.abort();
  }, timeoutMs);
  const failureReason = (fallback: 'network' | 'invalid-response'): ConnectionError['reason'] => {
    if (!controller.signal.aborted) return fallback;
    return timeout.reached ? 'timeout' : 'network';
  };
  const abortWithCaller = () => {
    controller.abort();
  };
  if (callerSignal?.aborted) abortWithCaller();
  callerSignal?.addEventListener('abort', abortWithCaller, { once: true });

  try {
    let response: Response;
    try {
      response = await fetchFn(url, { ...requestInit, signal: controller.signal });
    } catch {
      throw new ConnectionError(failureReason('network'));
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      const reason = failureReason('invalid-response');
      if (!allowInvalidBody || reason !== 'invalid-response') throw new ConnectionError(reason);
    }
    return { status: response.status, headers: response.headers, body };
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortWithCaller);
  }
}
