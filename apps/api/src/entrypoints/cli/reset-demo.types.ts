import type { STAGES } from './reset-demo.constants.js';

export type Stage = (typeof STAGES)[number];

export interface ResetTarget {
  readonly stage: Stage;
  readonly tableName: string;
  readonly region: string;
  readonly endpoint?: string;
}

/** Lo que el comando hace sobre la tabla de una etapa. */
export interface DemoTable {
  countPending(): Promise<number>;
  restock(): Promise<number>;
  purge(): Promise<number>;
  close(): void;
}

export interface ResetDemoDeps {
  readonly connect: (target: ResetTarget) => Promise<DemoTable>;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export interface ResetDemoIo {
  prompt(question: string): Promise<string>;
  print(line: string): void;
}
