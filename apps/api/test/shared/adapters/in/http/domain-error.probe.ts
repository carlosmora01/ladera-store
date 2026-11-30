import { afterEach, beforeEach } from '@jest/globals';
import { Body, Controller, Get, HttpException, Module, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { respond } from '../../../../../src/shared/adapters/in/http/result.response.js';
import { createNestApp } from '../../../../../src/shared/infrastructure/nest/create-nest-app.js';
import { domainError } from '../../../../../src/shared/domain/domain-error.js';
import { err, ok } from '../../../../../src/shared/domain/result.js';
import { MemoryLogger } from '../../../../support/memory.logger.js';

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

  @Get('unavailable')
  domainUnavailable(): unknown {
    return respond(err(domainError('GATEWAY_DOWN', 'unavailable', 'The gateway is down.')));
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

const probeOf = (app: NestFastifyApplication, logger: MemoryLogger) => ({
  app,
  logger,
  get: (path: string) => app.inject({ method: 'GET', url: `/api/v1/probe/${path}` }),
  post: (payload: string, headers: Record<string, string>) =>
    app.inject({ method: 'POST', url: '/api/v1/probe/echo', payload, headers }),
});

/** Levanta la app de prueba antes de cada prueba y la cierra después. */
export function useProbeApp(): () => ReturnType<typeof probeOf> {
  let current: ReturnType<typeof probeOf> | undefined;

  beforeEach(async () => {
    const logger = new MemoryLogger();
    const app = await createNestApp({ modules: [ProbeModule], swagger: false, logger });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    current = probeOf(app, logger);
  });

  afterEach(async () => {
    await current?.app.close();
    current = undefined;
  });

  return () => {
    if (current === undefined) throw new Error('The probe app is only available inside a test.');
    return current;
  };
}
