import { ForbiddenException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import type { Hasher } from '../../../application/ports/hasher.port.js';
import { ORIGIN_VERIFY_HEADER } from './origin-verify.constants.js';

/** Deja pasar solo lo que trae el secreto de origen en `x-origin-verify`. */
export class OriginVerifyGuard implements CanActivate {
  constructor(
    private readonly secret: string,
    private readonly hasher: Hasher,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<FastifyRequest>().headers[ORIGIN_VERIFY_HEADER];
    if (typeof header === 'string' && this.hasher.safeEqual(header, this.secret)) return true;
    throw new ForbiddenException();
  }
}
