// Result (Railway Oriented Programming): los casos de uso encadenan pasos y el primer error corta el
// resto. Solo los `Err` devueltos viajan por el carril de error; una excepción es un fallo de
// infraestructura y se propaga como rechazo de la promesa, nunca se convierte en `Err`.

export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}
export interface Err<E> {
  readonly ok: false;
  readonly error: E;
}
export type Result<T, E> = Ok<T> | Err<E>;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<E>(error: E): Err<E> {
  return { ok: false, error };
}

/** Junta los valores de una lista; si alguno falló, devuelve el primer error. */
export function combine<T, E>(results: readonly Result<T, E>[]): Result<T[], E> {
  const values: T[] = [];
  for (const result of results) {
    if (!result.ok) return result;
    values.push(result.value);
  }
  return ok(values);
}

/** Lo que puede devolver un paso encadenado: síncrono, una promesa o otro AsyncResult. */
type Step<T, E> = Result<T, E> | AsyncResult<T, E> | Promise<Result<T, E>>;

export class AsyncResult<T, E> implements PromiseLike<Result<T, E>> {
  private constructor(private readonly settled: Promise<Result<T, E>>) {}

  static from<T, E>(source: Result<T, E> | Promise<Result<T, E>>): AsyncResult<T, E> {
    return new AsyncResult(Promise.resolve(source));
  }

  static ok<T>(value: T): AsyncResult<T, never> {
    return AsyncResult.from(ok(value));
  }

  static err<E>(error: E): AsyncResult<never, E> {
    return AsyncResult.from(err(error));
  }

  map<U>(f: (value: T) => U | Promise<U>): AsyncResult<U, E> {
    return new AsyncResult<U, E>(
      this.settled.then(async (result) => (result.ok ? ok(await f(result.value)) : result)),
    );
  }

  mapErr<F>(f: (error: E) => F): AsyncResult<T, F> {
    return new AsyncResult<T, F>(this.settled.then((result) => (result.ok ? result : err(f(result.error)))));
  }

  andThen<U, F>(f: (value: T) => Step<U, F>): AsyncResult<U, E | F> {
    return new AsyncResult<U, E | F>(
      this.settled.then(async (result) => (result.ok ? await f(result.value) : result)),
    );
  }

  orElse<U, F>(f: (error: E) => Step<U, F>): AsyncResult<T | U, F> {
    return new AsyncResult<T | U, F>(
      this.settled.then(async (result) => (result.ok ? result : await f(result.error))),
    );
  }

  /** Efecto lateral sobre el valor Ok (registro, métricas); no cambia el resultado. */
  tap(f: (value: T) => void | Promise<void>): AsyncResult<T, E> {
    return new AsyncResult<T, E>(
      this.settled.then(async (result) => {
        if (result.ok) await f(result.value);
        return result;
      }),
    );
  }

  /** Cierra la cadena: elige la rama y devuelve lo que ella produce. */
  match<R>(onOk: (value: T) => R, onErr: (error: E) => R): Promise<R> {
    return this.settled.then((result) => (result.ok ? onOk(result.value) : onErr(result.error)));
  }

  // Hace que `await` sobre un AsyncResult entregue el Result.
  then<R1 = Result<T, E>, R2 = never>(
    onfulfilled?: ((value: Result<T, E>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.settled.then(onfulfilled, onrejected);
  }
}
