export interface DocumentedError {
  readonly status: number;
  /** Los códigos que puede traer, para quien lee el documento. */
  readonly description: string;
}
