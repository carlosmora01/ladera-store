import type { PipeTransform } from '@nestjs/common';

import { DomainErrorException } from '../../../../../shared/adapters/in/http/domain-error.exception.js';
import { domainError } from '../../../../../shared/domain/domain-error.js';
import { idempotencyKeySchema } from './order.dto.js';

/** La cabecera `Idempotency-Key`: obligatoria y un UUID. */
export class IdempotencyKeyPipe implements PipeTransform<string | undefined, string> {
  transform(value: string | undefined): string {
    if (value === undefined)
      throw new DomainErrorException(
        domainError('IDEMPOTENCY_KEY_REQUIRED', 'validation', 'The Idempotency-Key header is required.'),
      );
    if (!idempotencyKeySchema.safeParse(value).success)
      throw new DomainErrorException(
        domainError('VALIDATION_FAILED', 'validation', 'The request is not valid.', {
          issues: [{ path: 'Idempotency-Key', message: 'It must be a UUID.' }],
        }),
      );
    return value;
  }
}
