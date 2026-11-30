/** Forma de todo error del API: `{ error: { code, message, details?, requestId } }`. */
export interface ErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: Readonly<Record<string, unknown>>;
    readonly requestId: string;
  };
}

export function errorBody(
  code: string,
  message: string,
  requestId: string,
  details?: Readonly<Record<string, unknown>>,
): ErrorBody {
  return { error: { code, message, ...(details === undefined ? {} : { details }), requestId } };
}
