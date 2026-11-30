import { ForbiddenException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import type { Hasher } from '../../../application/ports/hasher.port.js';

export const ORIGIN_VERIFY_HEADER = 'x-origin-verify';

/** Deja pasar solo lo que trae el secreto de origen en `x-origin-verify`: así el API solo se alcanza por CloudFront. */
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
