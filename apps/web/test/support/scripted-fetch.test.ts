import { describe, expect, it } from '@jest/globals';

import { scriptedFetch } from './scripted-fetch';

describe('scriptedFetch', () => {
  it('answers in order with real responses and records every call', async () => {
    const fetchFn = scriptedFetch([
      { json: { ok: true }, headers: { 'idempotent-replayed': 'true' } },
      { status: 404, text: '<html></html>' },
      { status: 204 },
    ]);

    const first = await fetchFn('/one', { method: 'POST', body: '{}' });
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('application/json');
    expect(first.headers.get('idempotent-replayed')).toBe('true');
    expect(await first.json()).toEqual({ ok: true });

    const second = await fetchFn('/two', {});
    expect(second.status).toBe(404);
    expect(await second.text()).toBe('<html></html>');

    expect((await fetchFn('/three', {})).status).toBe(204);
    expect(fetchFn.calls.map((call) => call.url)).toEqual(['/one', '/two', '/three']);
    expect(fetchFn.calls[0]?.init.method).toBe('POST');
  });

  it('rejects with the scripted failure', async () => {
    const failure = new TypeError('Failed to fetch');
    await expect(scriptedFetch([{ fails: failure }])('/x', {})).rejects.toBe(failure);
  });

  it('hangs until the signal aborts and then rejects with an AbortError', async () => {
    const controller = new AbortController();
    const pending = scriptedFetch([{ hangs: true }])('/x', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects at once when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(scriptedFetch([{ hangs: true }])('/x', { signal: controller.signal })).rejects.toMatchObject(
      {
        name: 'AbortError',
      },
    );
  });

  it('fails loudly on a call that was not scripted', async () => {
    await expect(scriptedFetch([])('/extra', {})).rejects.toThrow('no scripted response');
  });
});
