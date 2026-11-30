import { describe, expect, it } from '@jest/globals';

import { useProbeApp } from './domain-error.probe.js';

describe('DomainErrorFilter with HTTP errors', () => {
  const probe = useProbeApp();
  const get = (path: string) => probe().get(path);
  const post = (payload: string, headers: Record<string, string>) => probe().post(payload, headers);

  it('answers another client HTTP error by its status with a generic code and message', async () => {
    const response = await get('http-teapot');

    expect(response.statusCode).toBe(418);
    expect(response.json()).toEqual({
      error: {
        code: 'REQUEST_REJECTED',
        message: 'The request could not be processed.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('answers any other server HTTP error as 500 INTERNAL_ERROR and logs it', async () => {
    const response = await get('http-bad-gateway');

    expect(response.statusCode).toBe(500);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('Upstream');
    expect(probe().logger.at('error')).toHaveLength(1);
  });

  it.each([['odd-cause'], ['text-cause']])(
    'answers 400 BAD_REQUEST for an HTTP error whose cause has no Fastify code (%s)',
    async (path) => {
      const response = await get(path);

      expect(response.statusCode).toBe(400);
      expect(response.json<{ error: { code: string } }>().error.code).toBe('BAD_REQUEST');
    },
  );

  it('answers 503 SERVICE_UNAVAILABLE without its message and logs it', async () => {
    const response = await get('http-unavailable');

    expect(response.statusCode).toBe(503);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body).not.toContain('10.0.0.7');
    expect(probe().logger.at('error')).toHaveLength(1);
  });

  it('an unknown route answers 404 NOT_FOUND in the same shape', async () => {
    const response = await probe().app.inject({ method: 'GET', url: '/api/v1/nothing-here' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'The route does not exist.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('a body over 16 KB answers 413 PAYLOAD_TOO_LARGE', async () => {
    const response = await post(JSON.stringify({ text: 'x'.repeat(17_000) }), {
      'content-type': 'application/json',
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'The request body is too large.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('malformed JSON answers 400 MALFORMED_JSON', async () => {
    const response = await post('{"broken":', { 'content-type': 'application/json' });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: {
        code: 'MALFORMED_JSON',
        message: 'The request body is not valid JSON.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('an empty body declared as JSON answers 400 MALFORMED_JSON', async () => {
    const response = await post('', { 'content-type': 'application/json' });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('MALFORMED_JSON');
  });

  it('an unsupported content type answers 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const response = await post('<a/>', { 'content-type': 'application/xml' });

    expect(response.statusCode).toBe(415);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('a method with no route on a known path answers 404 NOT_FOUND', async () => {
    const response = await probe().app.inject({ method: 'DELETE', url: '/api/v1/probe/fine' });

    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
  });
});
