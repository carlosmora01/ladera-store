/** La falla de una promesa que tiene que rechazar. */
export async function failureOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof Error) return error;
    throw new TypeError('The promise rejected with something that is not an Error');
  }
  throw new Error('The promise was expected to reject');
}
