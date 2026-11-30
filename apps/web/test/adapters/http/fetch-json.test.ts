import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { fetchJson, type FetchLike } from '../../../src/adapters/http/fetch-json';
import { ConnectionError } from '../../../src/ports/port.errors';
import { failureOf } from '../../support/failure-of';
import { scriptedFetch } from '../../support/scripted-fetch';

afterEach(() => {
  jest.useRealTimers();
});

describe('fetchJson', () => {
  it('parses a JSON body with its status and headers', async () => {
    const fetchFn = scriptedFetch([
      { status: 201, json: { id: 'tx-1' }, headers: { 'idempotent-replayed': 'true' } },
    ]);

    const result = await fetchJson(fetchFn, '/api/v1/transactions', { method: 'POST', timeoutMs: 1_000 });

    expect(result.status).toBe(201);
    expect(result.body).toEqual({ id: 'tx-1' });
    expect(result.headers.get('idempotent-replayed')).toBe('true');
  });

  it('does not read the status: an error status still brings its body', async () => {
    const fetchFn = scriptedFetch([{ status: 409, json: { error: { code: 'OUT_OF_STOCK' } } }]);
    const result = await fetchJson(fetchFn, '/x', { timeoutMs: 1_000 });
    expect(result.status).toBe(409);
    expect(result.body).toEqual({ error: { code: 'OUT_OF_STOCK' } });
  });

  it('passes the url and the init through, with its own signal and without timeoutMs', async () => {
    const fetchFn = scriptedFetch([{ json: {} }]);
    await fetchJson(fetchFn, '/api/v1/products', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: '{"a":1}',
      cache: 'no-store',
      credentials: 'same-origin',
      timeoutMs: 1_000,
    });

    const [call] = fetchFn.calls;
    expect(call?.url).toBe('/api/v1/products');
    expect(call?.init).toMatchObject({
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: '{"a":1}',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(call?.init).not.toHaveProperty('timeoutMs');
  });

  it('a rejected fetch is ConnectionError network', async () => {
    const fetchFn = scriptedFetch([{ fails: new TypeError('Failed to fetch') }]);

    const error = await failureOf(fetchJson(fetchFn, '/x', { timeoutMs: 1_000 }));

    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'network' });
  });

  it('aborts after timeoutMs as timeout', async () => {
    jest.useFakeTimers();
    const fetchFn = scriptedFetch([{ hangs: true }]);

    const pending = failureOf(fetchJson(fetchFn, '/x', { timeoutMs: 10_000 }));
    await jest.advanceTimersByTimeAsync(9_999);
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);

    const error = await pending;
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'timeout' });
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(true);
  });

  it('aborts while the body is still arriving as timeout', async () => {
    jest.useFakeTimers();
    // El cuerpo se corta cuando la señal se aborta.
    const slowBody: FetchLike = (_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    };

    const pending = failureOf(fetchJson(slowBody, '/x', { timeoutMs: 5_000 }));
    await jest.advanceTimersByTimeAsync(5_000);

    expect(await pending).toMatchObject({ reason: 'timeout' });
  });

  it('an HTML body is invalid-response', async () => {
    const html = '<!doctype html><html><body>Not the API</body></html>';
    const fetchFn = scriptedFetch([{ status: 200, text: html, headers: { 'content-type': 'text/html' } }]);

    const error = await failureOf(fetchJson(fetchFn, '/api/v1/products', { timeoutMs: 1_000 }));

    expect(error).toBeInstanceOf(ConnectionError);
    expect(error).toMatchObject({ reason: 'invalid-response' });
  });

  it('allowInvalidBody keeps the status when the body is not JSON', async () => {
    const fetchFn = scriptedFetch([
      { status: 401, text: '<html>denied</html>', headers: { 'content-type': 'text/html' } },
      { status: 429 },
      { status: 200, json: { ok: true } },
    ]);
    const options = { timeoutMs: 1_000, allowInvalidBody: true };

    expect(await fetchJson(fetchFn, '/x', options)).toMatchObject({ status: 401, body: undefined });
    expect(await fetchJson(fetchFn, '/x', options)).toMatchObject({ status: 429, body: undefined });
    expect(await fetchJson(fetchFn, '/x', options)).toMatchObject({ status: 200, body: { ok: true } });
  });

  it('allowInvalidBody does not hide a timeout while the body arrives', async () => {
    jest.useFakeTimers();
    const slowBody: FetchLike = (_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    };

    const pending = failureOf(fetchJson(slowBody, '/x', { timeoutMs: 5_000, allowInvalidBody: true }));
    await jest.advanceTimersByTimeAsync(5_000);

    expect(await pending).toMatchObject({ reason: 'timeout' });
  });

  it('an empty body is invalid-response', async () => {
    const fetchFn = scriptedFetch([{ status: 204 }]);
    const error = await failureOf(fetchJson(fetchFn, '/x', { timeoutMs: 1_000 }));
    expect(error).toMatchObject({ reason: 'invalid-response' });
  });

  it('clears its timer once the response arrives', async () => {
    jest.useFakeTimers();
    const fetchFn = scriptedFetch([{ json: { ok: true } }]);

    await fetchJson(fetchFn, '/x', { timeoutMs: 10_000 });

    expect(jest.getTimerCount()).toBe(0);
  });

  it('aborts the request when the signal of the caller aborts', async () => {
    const caller = new AbortController();
    const fetchFn = scriptedFetch([{ hangs: true }]);

    const pending = failureOf(fetchJson(fetchFn, '/x', { signal: caller.signal, timeoutMs: 10_000 }));
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(false);
    caller.abort();

    expect(await pending).toMatchObject({ reason: 'network' });
    expect(fetchFn.calls[0]?.init.signal?.aborted).toBe(true);
  });

  it('aborts at once when the signal of the caller was already aborted', async () => {
    const caller = new AbortController();
    caller.abort();
    const fetchFn = scriptedFetch([{ hangs: true }]);

    const error = await failureOf(fetchJson(fetchFn, '/x', { signal: caller.signal, timeoutMs: 10_000 }));

    expect(error).toMatchObject({ reason: 'network' });
  });

  it('still times out with a signal of the caller and stops listening to it afterwards', async () => {
    jest.useFakeTimers();
    const caller = new AbortController();
    const fetchFn = scriptedFetch([{ hangs: true }, { json: {} }]);

    const pending = failureOf(fetchJson(fetchFn, '/x', { signal: caller.signal, timeoutMs: 1_000 }));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(await pending).toMatchObject({ reason: 'timeout' });

    await fetchJson(fetchFn, '/y', { signal: caller.signal, timeoutMs: 1_000 });
    caller.abort();
    expect(fetchFn.calls[1]?.init.signal?.aborted).toBe(false);
  });

  it('never puts the url or the body of the request in the error', async () => {
    const fetchFn = scriptedFetch([{ fails: new TypeError('Failed to fetch') }]);

    const error = await failureOf(
      fetchJson(fetchFn, '/api/v1/lookup', {
        method: 'POST',
        body: '{"email":"ana@example.com"}',
        timeoutMs: 1_000,
      }),
    );

    const text = JSON.stringify(error) + error.message + String(error.stack);
    expect(text).not.toContain('ana@example.com');
    expect(text).not.toContain('/api/v1/lookup');
  });
});
