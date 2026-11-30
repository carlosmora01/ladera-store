export interface Wording {
  readonly code: string;
  readonly message: string;
}

export interface Translation extends Wording {
  readonly status: number;
  readonly details?: Readonly<Record<string, unknown>>;
}
