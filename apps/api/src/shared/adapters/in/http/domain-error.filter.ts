import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { Logger } from '../../../application/ports/logger.port.js';
import { errorBody } from './error-body.js';
import { translate } from './error-translation.mapper.js';

/** Filtro global: toda falla sale como `{ error: { code, message, details?, requestId } }`. */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const { status, code, message, details } = translate(exception);

    if (status >= 500) {
      this.logger.error('unhandled error', {
        requestId: request.id,
        method: request.method,
        error: exception,
      });
    }

    void reply.status(status).send(errorBody(code, message, request.id, details));
  }
}
