import { describe, expect, it } from '@jest/globals';

import { DomainErrorException } from '../../../../../src/shared/adapters/in/http/domain-error.exception.js';
import { respond } from '../../../../../src/shared/adapters/in/http/result.response.js';
import { domainError } from '../../../../../src/shared/domain/domain-error.js';
import { err, ok } from '../../../../../src/shared/domain/result.js';

describe('respond', () => {
  it('returns the value of an Ok result', () => {
    expect(respond(ok({ id: 'p-1' }))).toEqual({ id: 'p-1' });
  });

  it('throws a DomainErrorException carrying the domain error of an Err result', () => {
    const failure = domainError('NO_SUCH_THING', 'not_found', 'There is no such thing.', { id: 'p-1' });

    let thrown: unknown;
    try {
      respond(err(failure));
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(DomainErrorException);
    expect((thrown as DomainErrorException).error).toBe(failure);
    expect((thrown as DomainErrorException).message).toBe('There is no such thing.');
    expect((thrown as DomainErrorException).name).toBe('DomainErrorException');
  });
});
