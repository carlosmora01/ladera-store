import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import { LogNotifier } from './adapters/out/notifications/log.notifier.js';
import { DynamoCustomerRepository } from './adapters/out/persistence/dynamo-customer.repository.js';
import { DynamoTransactionRepository } from './adapters/out/persistence/dynamo-transaction.repository.js';
import { InMemoryCustomerRepository } from './adapters/out/persistence/in-memory-customer.repository.js';
import { InMemoryTransactionRepository } from './adapters/out/persistence/in-memory-transaction.repository.js';
import { RandomReferenceGenerator } from './adapters/out/references/random-reference.generator.js';
import { GetTransaction } from './application/use-cases/get-transaction.use-case.js';
import { LookUpTransaction } from './application/use-cases/look-up-transaction.use-case.js';
import { PlaceOrder } from './application/use-cases/place-order.use-case.js';
import { QuoteOrder } from './application/use-cases/quote-order.use-case.js';
import { ReconcilePendingTransactions } from './application/use-cases/reconcile-pending-transactions.use-case.js';
import { SettleTransaction } from './application/use-cases/settle-transaction.use-case.js';
import type { CheckoutAdapters, CheckoutDependencies, CheckoutUseCases } from './checkout.wiring.types.js';

export function buildCheckoutUseCases(deps: CheckoutDependencies): CheckoutUseCases {
  const { transactionRepository: transactions, unitOfWork, clock, ids, hasher, logger } = deps;
  const quoteOrder = new QuoteOrder(deps.productCatalog);
  const settle = new SettleTransaction({
    transactions,
    unitOfWork,
    stock: deps.stockReservations,
    notifier: deps.notifier ?? new LogNotifier(logger),
    clock,
    ids,
    logger,
  });
  return {
    quoteOrder,
    placeOrder: new PlaceOrder({
      quoteOrder,
      settle,
      transactions,
      customers: deps.customerRepository,
      stock: deps.stockReservations,
      gateway: deps.paymentGateway,
      references: deps.referenceGenerator,
      unitOfWork,
      clock,
      ids,
      hasher,
      logger,
    }),
    getTransaction: new GetTransaction({ transactions, gateway: deps.paymentGateway, settle, clock }),
    lookUpTransaction: new LookUpTransaction(transactions),
    settleTransaction: settle,
    reconcilePendingTransactions: new ReconcilePendingTransactions({
      transactions,
      gateway: deps.paymentGateway,
      settle,
      clock,
      logger,
    }),
  };
}

export function createInMemoryCheckoutAdapters(): CheckoutAdapters {
  return {
    transactionRepository: new InMemoryTransactionRepository(),
    customerRepository: new InMemoryCustomerRepository(),
    referenceGenerator: new RandomReferenceGenerator(),
  };
}

export function createDynamoCheckoutAdapters(aws: {
  client: DynamoDBDocumentClient;
  tableName: string;
}): CheckoutAdapters {
  return {
    transactionRepository: new DynamoTransactionRepository(aws.client, aws.tableName),
    customerRepository: new DynamoCustomerRepository(),
    referenceGenerator: new RandomReferenceGenerator(),
  };
}
