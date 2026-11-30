import { expect, it } from '@jest/globals';

import { buildContainer } from '../../../../src/composition/container.js';
import { loadAppConfig } from '../../../../src/shared/infrastructure/config/load-app-config.js';
import { describeWithDynamo, useDynamoTable } from '../../../support/dynamo-table.js';
import { FixedClock } from '../../../support/fixed.clock.js';
import { MemoryLogger } from '../../../support/memory.logger.js';
import { ScriptedPaymentGateway } from '../../../support/scripted-payment-gateway.js';
import { unwrap } from '../domain/checkout.fixtures.js';
import { GEISHA, anOrder } from './checkout.harness.js';

describeWithDynamo('SettleTransaction on DynamoDB Local', () => {
  const table = useDynamoTable();

  async function setUp() {
    const gateway = new ScriptedPaymentGateway();
    const logger = new MemoryLogger();
    const config = loadAppConfig({
      ADAPTERS: 'aws',
      AWS_REGION: 'us-east-1',
      TABLE_NAME: table().tableName,
      DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
    });
    const container = await buildContainer(config, {
      logger,
      clock: new FixedClock(),
      paymentGateway: gateway,
    });
    await container.catalog.restockCatalog.execute();
    const { checkout, catalog } = container;
    return {
      checkout,
      gateway,
      logger,
      stock: async (): Promise<number | undefined> => {
        const found = await catalog.getProduct.execute({ productId: GEISHA });
        return found.ok ? found.value.stock : undefined;
      },
      // Un pedido de 2 Geisha que la pasarela rechazó: la tienda lo cerró y devolvió el stock.
      placeStoreClosed: async (): Promise<string> => {
        gateway.onCharge = () => ({ kind: 'rejected', reason: 'No reply' });
        const placed = unwrap(await checkout.placeOrder.execute(anOrder())).transaction;
        gateway.onCharge = () => ({ kind: 'unknown' });
        return placed.reference;
      },
    };
  }

  it('a late APPROVED re-reserves the stock, settles and creates the delivery in one write', async () => {
    const { checkout, stock, placeStoreClosed } = await setUp();
    const reference = await placeStoreClosed();
    expect(await stock()).toBe(3);

    const view = unwrap(await checkout.settleTransaction.execute({ reference, status: 'APPROVED' }));

    expect(view).toMatchObject({ status: 'APPROVED', reason: null, delivery: { status: 'PREPARING' } });
    expect(await stock()).toBe(1);
  });

  it('a late APPROVED without stock settles with the delivery ON_HOLD, and a later VOIDED releases nothing', async () => {
    const { checkout, stock, logger, placeStoreClosed } = await setUp();
    const reference = await placeStoreClosed();
    // Otro pedido se lleva las bolsas que la tienda había devuelto: queda 1 y se necesitan 2.
    unwrap(await checkout.placeOrder.execute(anOrder()));
    expect(await stock()).toBe(1);

    const approved = unwrap(await checkout.settleTransaction.execute({ reference, status: 'APPROVED' }));

    expect(approved).toMatchObject({ status: 'APPROVED', delivery: { status: 'ON_HOLD' } });
    expect(await stock()).toBe(1);
    expect(logger.at('error').map((entry) => entry.message)).toEqual(['Paid without stock']);

    const voided = unwrap(await checkout.settleTransaction.execute({ reference, status: 'VOIDED' }));

    expect(voided).toMatchObject({ status: 'VOIDED', delivery: { status: 'CANCELLED' } });
    expect(await stock()).toBe(1);
  });

  it('VOIDED after APPROVED cancels the delivery and gives the stock back in one write', async () => {
    const { checkout, stock } = await setUp();
    const { transaction } = unwrap(await checkout.placeOrder.execute(anOrder()));
    expect(await stock()).toBe(1);
    await checkout.settleTransaction.execute({ reference: transaction.reference, status: 'APPROVED' });

    const voided = unwrap(
      await checkout.settleTransaction.execute({ reference: transaction.reference, status: 'VOIDED' }),
    );

    expect(voided).toMatchObject({ status: 'VOIDED', delivery: { status: 'CANCELLED' } });
    expect(await stock()).toBe(3);
  });
});
