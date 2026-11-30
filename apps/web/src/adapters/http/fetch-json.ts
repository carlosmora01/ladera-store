import { ConnectionError } from '../../ports/port.errors';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Pide JSON con tiempo límite. No interpreta el código de estado: eso lo hace cada adaptador. */
export async function fetchJson(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit & { timeoutMs: number },
): Promise<{ status: number; headers: Headers; body: unknown }> {
  const { timeoutMs, signal: callerSignal, ...requestInit } = init;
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
      throw new ConnectionError(failureReason('invalid-response'));
    }
    return { status: response.status, headers: response.headers, body };
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortWithCaller);
  }
}
