import { TransactionCanceledException, type CancellationReason } from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient, TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';

/** Qué hacer con un TransactWriteItems: dejarlo seguir, darlo por bueno sin enviarlo, o fallar. */
export type TransactWriteReply = 'send' | 'succeed' | Error;

export interface TransactWriteInterceptor {
  /** Cada TransactWriteItems que se intentó enviar, reintentos incluidos. */
  readonly calls: readonly TransactWriteCommandInput[];
  remove(): void;
}

let installed = 0;

/** Intercepta los TransactWriteItems del cliente antes de que salgan; los demás comandos pasan sin tocar. */
export function interceptTransactWrites(
  client: DynamoDBDocumentClient,
  reply: (input: TransactWriteCommandInput) => TransactWriteReply,
): TransactWriteInterceptor {
  const calls: TransactWriteCommandInput[] = [];
  installed += 1;
  const name = `transact-write-interceptor-${String(installed)}`;

  client.middlewareStack.add(
    (next, context) => async (args) => {
      if (context.commandName !== 'TransactWriteItemsCommand') return next(args);
      // En este paso la entrada aún no está convertida a AttributeValue.
      const input = args.input as TransactWriteCommandInput;
      calls.push(input);
      const decision = reply(input);
      if (decision === 'send') return next(args);
      if (decision === 'succeed') return { output: { $metadata: {} }, response: {} };
      throw decision;
    },
    { step: 'initialize', name, priority: 'high' },
  );

  return { calls, remove: () => client.middlewareStack.remove(name) };
}

/** Una cancelación de transacción con un motivo por operación, como la arma DynamoDB. */
export function cancellation(reasons: CancellationReason[]): TransactionCanceledException {
  const codes = reasons.map((reason) => reason.Code ?? 'None').join(', ');
  return new TransactionCanceledException({
    message: `Transaction cancelled, please refer cancellation reasons for specific reasons [${codes}]`,
    $metadata: {},
    CancellationReasons: reasons,
  });
}

/** La cancelación que DynamoDB da cuando otra transacción tiene tomado el primer ítem. */
export function transactionConflict(operations: number): TransactionCanceledException {
  return cancellation([
    { Code: 'TransactionConflict' },
    ...Array.from({ length: operations - 1 }, () => ({ Code: 'None' })),
  ]);
}
