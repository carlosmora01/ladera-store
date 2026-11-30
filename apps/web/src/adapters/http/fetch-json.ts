import { ConnectionError } from '../../ports/port.errors';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Pide JSON con tiempo límite. No interpreta el código de estado: eso lo hace cada adaptador. */
export async function fetchJson(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit & { timeoutMs: number },
): Promise<{ status: number; headers: Headers; body: unknown }> {
  const { timeoutMs, ...requestInit } = init;
  const controller = new AbortController();
  // Solo el temporizador aborta esta señal.
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetchFn(url, { ...requestInit, signal: controller.signal });
    } catch {
      throw new ConnectionError(controller.signal.aborted ? 'timeout' : 'network');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ConnectionError(controller.signal.aborted ? 'timeout' : 'invalid-response');
    }
    return { status: response.status, headers: response.headers, body };
  } finally {
    clearTimeout(timer);
  }
}
