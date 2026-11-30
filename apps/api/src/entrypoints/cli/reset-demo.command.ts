import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { buildContainer } from '../../composition/container.js';
import { DEFAULT_AWS_REGION } from '../../shared/infrastructure/config/app-config.schema.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';
import { createDocumentClient } from '../../shared/infrastructure/dynamodb/dynamo.client.js';
import { DynamoDemoPurger } from './dynamo-demo.purger.js';

const STAGES = ['local', 'dev', 'prod'] as const;
type Stage = (typeof STAGES)[number];

const USAGE =
  'Usage: npm run ops:reset-demo -w apps/api -- --stage <local|dev|prod> [--purge] [--force] [--table <name>]';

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

// El stock se repone con el caso de uso del catálogo; de esta configuración solo cuentan la región y la tabla.
async function connectToDynamo(target: ResetTarget): Promise<DemoTable> {
  const client = createDocumentClient({
    region: target.region,
    ...(target.endpoint === undefined ? {} : { endpoint: target.endpoint }),
  });
  const config = loadAppConfig({
    ADAPTERS: 'aws',
    AWS_REGION: target.region,
    TABLE_NAME: target.tableName,
    DYNAMODB_ENDPOINT: target.endpoint,
  });
  const { catalog } = await buildContainer(config);
  const purger = new DynamoDemoPurger(client, target.tableName);
  return {
    countPending: () => purger.countPending(),
    restock: async () => {
      const result = await catalog.restockCatalog.execute();
      return result.ok ? result.value.restocked : 0;
    },
    purge: () => purger.purge(),
    close: () => {
      client.destroy();
    },
  };
}

function parse(args: readonly string[], env: ResetDemoDeps['env']): ResetTarget | null {
  const { values } = parseArgs({
    args: [...args],
    options: {
      stage: { type: 'string' },
      table: { type: 'string' },
      endpoint: { type: 'string' },
      region: { type: 'string' },
      purge: { type: 'boolean' },
      force: { type: 'boolean' },
    },
    strict: true,
  });
  const stage = STAGES.find((candidate) => candidate === values.stage);
  if (stage === undefined) return null;
  return {
    stage,
    tableName: values.table ?? `ladera-store-${stage}`,
    region: values.region ?? env.AWS_REGION ?? DEFAULT_AWS_REGION,
    ...(values.endpoint === undefined ? {} : { endpoint: values.endpoint }),
  };
}

const flag = (args: readonly string[], name: string): boolean => args.includes(`--${name}`);

/** Deja la tienda de una etapa como recién desplegada. Devuelve el código de salida. */
export async function runResetDemo(
  args: readonly string[],
  io: ResetDemoIo,
  deps: Partial<ResetDemoDeps> = {},
): Promise<number> {
  let target: ResetTarget | null;
  try {
    target = parse(args, deps.env ?? process.env);
  } catch {
    target = null;
  }
  if (target === null) {
    io.print(USAGE);
    return 2;
  }

  const table = await (deps.connect ?? connectToDynamo)(target);
  try {
    const pending = await table.countPending();
    if (pending > 0) {
      const counted = `${String(pending)} pending transaction${pending === 1 ? '' : 's'}`;
      if (!flag(args, 'force')) {
        io.print(
          `Refusing: ${counted} in ${target.tableName}. Restocking over reserved stock oversells; --force skips this check.`,
        );
        return 1;
      }
      io.print(`Warning: ${counted} in ${target.tableName}; continuing because of --force.`);
    }

    const answer = await io.prompt(`Type the stage name (${target.stage}) to reset ${target.tableName}: `);
    if (answer.trim() !== target.stage) {
      io.print('Aborted: the confirmation did not match the stage name.');
      return 1;
    }

    io.print(`Restocked ${String(await table.restock())} products.`);
    if (flag(args, 'purge'))
      io.print(`Purged ${String(await table.purge())} items (everything but the products).`);
    return 0;
  } finally {
    table.close();
  }
}

// Solo al correrlo como comando, no al importarlo desde las pruebas.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    process.exitCode = await runResetDemo(process.argv.slice(2), {
      prompt: (question) => terminal.question(question),
      print: (line) => {
        console.log(line);
      },
    });
  } finally {
    terminal.close();
  }
}
