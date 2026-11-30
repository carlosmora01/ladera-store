import { describe, expect, it, jest } from '@jest/globals';

import { AsyncResult, combine, err, ok, type Result } from '../../../src/shared/domain/result.js';

describe('Result', () => {
  it('ok and err build the two sides of the rail', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('boom')).toEqual({ ok: false, error: 'boom' });
  });

  it('combine returns every value when all are Ok', () => {
    expect(combine([ok(1), ok(2), ok(3)])).toEqual(ok([1, 2, 3]));
    expect(combine([])).toEqual(ok([]));
  });

  it('combine returns the first Err', () => {
    const results: Result<number, string>[] = [ok(1), err('first'), ok(3), err('second')];

    expect(combine(results)).toEqual(err('first'));
  });
});

describe('AsyncResult', () => {
  it('map transforms only Ok', async () => {
    const mapped = await AsyncResult.ok(2).map((n) => n * 10);
    const untouched = await AsyncResult.err('boom').map((n: number) => n * 10);

    expect(mapped).toEqual(ok(20));
    expect(untouched).toEqual(err('boom'));
  });

  it('map accepts an async mapper', async () => {
    const mapped = await AsyncResult.ok(2).map((n) => Promise.resolve(n + 1));

    expect(mapped).toEqual(ok(3));
  });

  it('mapErr transforms only Err', async () => {
    const mapped = await AsyncResult.err('boom').mapErr((message) => message.length);
    const untouched = await AsyncResult.ok(1).mapErr((message: string) => message.length);

    expect(mapped).toEqual(err(4));
    expect(untouched).toEqual(ok(1));
  });

  it('andThen short-circuits on the first Err and never runs later steps', async () => {
    const afterFailure = jest.fn((n: number) => ok(n + 1));
    const afterFailureAsync = jest.fn((n: number) => Promise.resolve(ok(n + 1)));
    const failing = jest.fn((): Result<number, string> => err('first failure'));

    const result = await AsyncResult.ok(1)
      .andThen(failing)
      .andThen(afterFailure)
      .andThen(afterFailureAsync)
      .map(afterFailure);

    expect(result).toEqual(err('first failure'));
    expect(failing).toHaveBeenCalledTimes(1);
    expect(afterFailure).not.toHaveBeenCalled();
    expect(afterFailureAsync).not.toHaveBeenCalled();
  });

  it('andThen accepts sync, async and AsyncResult steps', async () => {
    const result = await AsyncResult.ok(1)
      .andThen((n) => ok(n + 1))
      .andThen((n) => Promise.resolve(ok(n * 10)))
      .andThen((n) => AsyncResult.ok(n + 5));

    expect(result).toEqual(ok(25));
  });

  it('andThen widens the error type with the error of the step', async () => {
    const result: Result<number, 'first' | 'second'> = await AsyncResult.from(
      Promise.resolve<Result<number, 'first'>>(ok(1)),
    ).andThen((n) => (n > 0 ? err('second' as const) : ok(n)));

    expect(result).toEqual(err('second'));
  });

  it('orElse recovers from Err', async () => {
    const recovered = await AsyncResult.err('boom').orElse((message) => ok(message.length));
    const recoveredAsync = await AsyncResult.err('boom').orElse((message) =>
      AsyncResult.ok(message.toUpperCase()),
    );
    const recoveredPromise = await AsyncResult.err('boom').orElse((message) =>
      Promise.resolve(ok(`${message}!`)),
    );

    expect(recovered).toEqual(ok(4));
    expect(recoveredAsync).toEqual(ok('BOOM'));
    expect(recoveredPromise).toEqual(ok('boom!'));
  });

  it('orElse leaves an Ok untouched and never runs the recovery', async () => {
    const recovery = jest.fn(() => ok(0));

    const result = await AsyncResult.ok(7).orElse(recovery);

    expect(result).toEqual(ok(7));
    expect(recovery).not.toHaveBeenCalled();
  });

  it('tap runs only on Ok and keeps the value', async () => {
    const seen = jest.fn<(value: number) => void>();
    const seenAsync = jest.fn<(value: number) => Promise<void>>(() => Promise.resolve());

    const tapped = await AsyncResult.ok(5).tap(seen).tap(seenAsync);
    const skipped = await AsyncResult.err('boom').tap(seen);

    expect(tapped).toEqual(ok(5));
    expect(skipped).toEqual(err('boom'));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(5);
    expect(seenAsync).toHaveBeenCalledTimes(1);
    expect(seenAsync).toHaveBeenCalledWith(5);
  });

  it('match picks the branch', async () => {
    const onOk = (n: number): string => `ok:${String(n)}`;
    const onErr = (message: string): string => `err:${message}`;

    await expect(AsyncResult.ok(1).match(onOk, onErr)).resolves.toBe('ok:1');
    await expect(AsyncResult.err('boom').match(onOk, onErr)).resolves.toBe('err:boom');
  });

  it('from wraps a sync Result and a Promise of Result', async () => {
    expect(await AsyncResult.from(ok(1))).toEqual(ok(1));
    expect(await AsyncResult.from(Promise.resolve(err('boom')))).toEqual(err('boom'));
  });

  it('await of an AsyncResult yields the Result', async () => {
    const result: Result<number, never> = await AsyncResult.ok(3);

    expect(result).toEqual(ok(3));
  });

  describe('exceptions are infrastructure failures, not business errors', () => {
    const failure = new Error('database is down');

    it('a step that throws rejects the chain instead of becoming an Err', async () => {
      const laterStep = jest.fn((n: number) => ok(n));

      const chain = AsyncResult.ok(1)
        .andThen((): Result<number, string> => {
          throw failure;
        })
        .andThen(laterStep);

      await expect(chain).rejects.toBe(failure);
      expect(laterStep).not.toHaveBeenCalled();
    });

    it('an async step that rejects propagates through every operator', async () => {
      const rejecting = Promise.reject<Result<number, string>>(failure);

      await expect(AsyncResult.from(rejecting).map((n) => n + 1)).rejects.toBe(failure);
      await expect(AsyncResult.from(rejecting).mapErr((message) => message)).rejects.toBe(failure);
      await expect(AsyncResult.from(rejecting).tap(() => undefined)).rejects.toBe(failure);
      await expect(AsyncResult.from(rejecting).orElse((message) => err(message))).rejects.toBe(failure);
      await expect(AsyncResult.from(rejecting).match(String, String)).rejects.toBe(failure);
    });

    it('map, tap and orElse callbacks that throw reject too', async () => {
      await expect(
        AsyncResult.ok(1).map(() => {
          throw failure;
        }),
      ).rejects.toBe(failure);
      await expect(
        AsyncResult.ok(1).tap(() => {
          throw failure;
        }),
      ).rejects.toBe(failure);
      await expect(
        AsyncResult.err('boom').orElse((): Result<number, string> => {
          throw failure;
        }),
      ).rejects.toBe(failure);
    });
  });
});
