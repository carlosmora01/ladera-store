import { describe, expect, it } from '@jest/globals';

import type { DomainErrorKind } from '../../../../../src/shared/domain/domain-error.js';
import { useProbeApp } from './domain-error.probe.js';

const KINDS: [DomainErrorKind, number][] = [
  ['validation', 400],
  ['unauthorized', 401],
  ['not_found', 404],
  ['conflict', 409],
  ['unprocessable', 422],
  ['unavailable', 503],
];

const KIND_ROUTES: Record<DomainErrorKind, string> = {
  validation: 'validation',
  unauthorized: 'unauthorized',
  not_found: 'not-found',
  conflict: 'conflict',
  unprocessable: 'unprocessable',
  unavailable: 'unavailable',
};

describe('DomainErrorFilter', () => {
  const probe = useProbeApp();
  const get = (path: string) => probe().get(path);

  it.each(KINDS)('translates a %s domain error to %i', async (kind, status) => {
    const response = await get(KIND_ROUTES[kind]);

    expect(response.statusCode).toBe(status);
    expect(response.json<{ error: { requestId: string } }>().error.requestId).toBe(
      response.headers['x-request-id'],
    );
  });

  it('answers { error: { code, message, details, requestId } } for a domain error', async () => {
    const response = await get('conflict');

    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({
      error: {
        code: 'TAKEN',
        message: 'Already taken.',
        details: { by: 'someone-else' },
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('omits details when the domain error has none', async () => {
    const response = await get('not-found');

    expect(response.json()).toEqual({
      error: {
        code: 'NO_SUCH_THING',
        message: 'There is no such thing.',
        requestId: response.headers['x-request-id'],
      },
    });
  });

  it('lets an Ok result through with the route status', async () => {
    const response = await get('fine');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ fine: true });
  });

  it('an unexpected error answers 500 INTERNAL_ERROR without its message', async () => {
    const response = await get('unexpected');

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong. Try again later.',
        requestId: response.headers['x-request-id'],
      },
    });
    expect(response.body).not.toContain('hunter2');
    expect(response.body).not.toContain('postgres');
  });

  it('logs the unexpected error with the request id', async () => {
    const response = await get('unexpected');

    expect(probe().logger.at('error')).toEqual([
      {
        level: 'error',
        message: 'unhandled error',
        context: {
          requestId: response.headers['x-request-id'],
          method: 'GET',
          error: expect.objectContaining({
            message: 'connection to postgres://user:hunter2@db.internal failed',
          }),
        },
      },
    ]);
  });

  it('answers 500 INTERNAL_ERROR for something thrown that is not an Error', async () => {
    const response = await get('thrown-text');

    expect(response.statusCode).toBe(500);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('a plain string');
    expect(probe().logger.at('error')).toHaveLength(1);
  });

  it('does not log the expected business errors as errors', async () => {
    await get('conflict');

    expect(probe().logger.at('error')).toEqual([]);
  });
});
