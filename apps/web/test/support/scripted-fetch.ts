import type { FetchLike } from '../../src/adapters/http/fetch-json';

/** Respuesta con cuerpo JSON (`json`), de texto (`text`) o vacía. */
export interface ScriptedReply {
  status?: number;
  headers?: Record<string, string>;
  json?: unknown;
  text?: string;
}

/** El `fetch` rechaza. */
export interface ScriptedFailure {
  fails: Error;
}

/** El `fetch` no responde hasta que se aborta la señal. */
export interface ScriptedHang {
  hangs: true;
}

export type ScriptedResponse = ScriptedReply | ScriptedFailure | ScriptedHang;

export interface ScriptedCall {
  url: string;
  init: RequestInit;
}

function toResponse(reply: ScriptedReply): Response {
  const { status = 200, headers = {} } = reply;
  if ('json' in reply) {
    return new Response(JSON.stringify(reply.json), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  }
  if (reply.text !== undefined) {
    return new Response(reply.text, { status, headers: { 'content-type': 'text/plain', ...headers } });
  }
  return new Response(null, { status, headers });
}

function hangUntilAborted(signal: AbortSignal | null | undefined): Promise<Response> {
  return new Promise<Response>((_resolve, reject) => {
    const abort = () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/** Contesta en orden lo que dice el guion y guarda cada llamada en `calls`. */
export function scriptedFetch(responses: readonly ScriptedResponse[]): FetchLike & { calls: ScriptedCall[] } {
  const calls: ScriptedCall[] = [];
  const fetchFn: FetchLike = (url, init) => {
    calls.push({ url, init });
    const next = responses[calls.length - 1];
    if (next === undefined) {
      return Promise.reject(
        new Error(`scriptedFetch: call ${calls.length} to ${url} has no scripted response`),
      );
    }
    if ('fails' in next) return Promise.reject(next.fails);
    if ('hangs' in next) return hangUntilAborted(init.signal);
    return Promise.resolve(toResponse(next));
  };
  return Object.assign(fetchFn, { calls });
}

/** El cuerpo JSON que mandó una llamada. */
export function sentJson(call: ScriptedCall | undefined): unknown {
  const body = call?.init.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}
