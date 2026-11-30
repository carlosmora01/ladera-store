import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';

import { connectToDynamo } from './dynamo-demo.connector.js';
import { USAGE } from './reset-demo.constants.js';
import { flag, parseResetTarget } from './reset-demo.parser.js';
import type { ResetDemoDeps, ResetDemoIo, ResetTarget } from './reset-demo.types.js';

/** Deja la tienda de una etapa como recién desplegada. Devuelve el código de salida. */
export async function runResetDemo(
  args: readonly string[],
  io: ResetDemoIo,
  deps: Partial<ResetDemoDeps> = {},
): Promise<number> {
  let target: ResetTarget | null;
  try {
    target = parseResetTarget(args, deps.env ?? process.env);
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
