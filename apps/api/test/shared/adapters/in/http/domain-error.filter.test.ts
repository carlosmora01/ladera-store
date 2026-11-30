import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Body, Controller, Get, HttpException, Module, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { respond } from '../../../../../src/shared/adapters/in/http/result.response.js';
import { createNestApp } from '../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { domainError, type DomainErrorKind } from '../../../../../src/shared/domain/domain-error.js';
import { err, ok } from '../../../../../src/shared/domain/result.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

const KINDS: [DomainErrorKind, number][] = [
  ['validation', 400],
  ['unauthorized', 401],
  ['not_found', 404],
  ['conflict', 409],
  ['unprocessable', 422],
];

@Controller('probe')
class ProbeController {
  @Get('validation')
  validation(): unknown {
    return respond(err(domainError('BAD_INPUT', 'validation', 'The input is not valid.', { field: 'name' })));
  }

  @Get('unauthorized')
  unauthorized(): unknown {
    return respond(err(domainError('NO_ACCESS', 'unauthorized', 'You cannot do that.')));
  }

  @Get('not-found')
  notFound(): unknown {
    return respond(err(domainError('NO_SUCH_THING', 'not_found', 'There is no such thing.')));
  }

  @Get('conflict')
  conflict(): unknown {
    return respond(err(domainError('TAKEN', 'conflict', 'Already taken.', { by: 'someone-else' })));
  }

  @Get('unprocessable')
  unprocessable(): unknown {
    return respond(err(domainError('OUT_OF_STOCK', 'unprocessable', 'Not enough bags.', { available: 1 })));
  }

  @Get('fine')
  fine(): unknown {
    return respond(ok({ fine: true }));
  }

  @Get('unexpected')
  unexpected(): never {
    throw new Error('connection to postgres://user:hunter2@db.internal failed');
  }

  @Get('thrown-text')
  thrownText(): never {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw 'a plain string';
  }

  @Get('http-teapot')
  teapot(): never {
    throw new HttpException('I am a teapot with internal notes', 418);
  }

  @Get('http-bad-gateway')
  badGateway(): never {
    throw new HttpException('Upstream said no', 502);
  }

  @Get('odd-cause')
  oddCause(): never {
    throw new HttpException('Has a cause without a text code', 400, { cause: { code: 42 } });
  }

  @Get('text-cause')
  textCause(): never {
    throw new HttpException('Has a cause that is not an object', 400, { cause: 'just text' });
  }

  @Get('http-unavailable')
  unavailable(): never {
    throw new HttpException('The pool is exhausted at 10.0.0.7', 503);
  }

  @Post('echo')
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

const KIND_ROUTES: Record<DomainErrorKind, string> = {
  validation: 'validation',
  unauthorized: 'unauthorized',
  not_found: 'not-found',
  conflict: 'conflict',
  unprocessable: 'unprocessable',
};

describe('DomainErrorFilter', () => {
  let app: NestFastifyApplication;
  let logger: MemoryLogger;

  beforeEach(async () => {
    logger = new MemoryLogger();
    app = await createNestApp({ modules: [ProbeModule], swagger: false, logger });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterEach(async () => {
    await app.close();
  });

  const get = (path: string) => app.inject({ method: 'GET', url: `/api/v1/probe/${path}` });
  const post = (payload: string, headers: Record<string, string>) =>
    app.inject({ method: 'POST', url: '/api/v1/probe/echo', payload, headers });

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

    expect(logger.at('error')).toEqual([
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
    expect(logger.at('error')).toHaveLength(1);
  });

  it('does not log the expected business errors as errors', async () => {
    await get('conflict');

    expect(logger.at('error')).toEqual([]);
  });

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
    expect(logger.at('error')).toHaveLength(1);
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
    expect(logger.at('error')).toHaveLength(1);
  });

  it('an unknown route answers 404 NOT_FOUND in the same shape', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/nothing-here' });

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
    const response = await app.inject({ method: 'DELETE', url: '/api/v1/probe/fine' });

    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
  });
});
