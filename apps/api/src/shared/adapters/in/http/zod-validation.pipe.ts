import type { PipeTransform } from '@nestjs/common';
import type { ZodType, z } from 'zod';

import { domainError } from '../../../domain/domain-error.js';
import { DomainErrorException } from './domain-error.exception.js';

// Un cuerpo de 16 KB puede producir miles de problemas; la respuesta no debe crecer con él.
const MAX_REPORTED_ISSUES = 20;

/** Valida con un esquema de Zod y entrega el valor ya interpretado. Si no cumple: 400 `VALIDATION_FAILED`. */
export class ZodValidationPipe<S extends ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const parsed = this.schema.safeParse(value);
    if (parsed.success) return parsed.data;

    // Solo ruta y mensaje: Zod nunca copia el valor rechazado, y aquí tampoco.
    const issues = parsed.error.issues.slice(0, MAX_REPORTED_ISSUES).map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
    }));
    throw new DomainErrorException(
      domainError('VALIDATION_FAILED', 'validation', 'The request is not valid.', { issues }),
    );
  }
}
