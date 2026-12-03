import { afterAll, beforeAll, expect, it } from '@jest/globals';

import { describeWithDynamo, useDynamoTable } from '../support/dynamo-table.js';
import { GEISHA, anOrderBody, get, pay, startApi, stockOfGeisha, type Api } from './e2e.harness.js';

describeWithDynamo('checkout over HTTP on DynamoDB Local', () => {
  const table = useDynamoTable();
  let api: Api;

  beforeAll(async () => {
    api = await startApi({
      env: {
        ADAPTERS: 'aws',
        AWS_REGION: 'us-east-1',
        TABLE_NAME: table().tableName,
        DYNAMODB_ENDPOINT: process.env.DYNAMODB_TEST_ENDPOINT,
      },
    });
  });

  afterAll(async () => {
    await api.app.close();
  });

  it('the happy purchase: quote, pay, read it back', async () => {
    await api.container.catalog.restockCatalog.execute();

    const paid = await pay(api, anOrderBody());

    expect(paid.statusCode).toBe(201);
    const { id } = paid.json<{ id: string }>();
    expect(await stockOfGeisha(api)).toBe(1);
    const read = await get(api, `/api/v1/transactions/${id}`);
    expect(read.json()).toMatchObject({ id, status: 'APPROVED', email: 'a***@example.com' });
  });

  it("two parallel payments for Geisha's last 3 bags: one 201, one 409 OUT_OF_STOCK", async () => {
    await api.container.catalog.restockCatalog.execute();
    const threeBags = anOrderBody({
      items: [{ productId: GEISHA, quantity: 3 }],
      expectedTotalInCents: 3 * 9_600_000 + 5_472_000 + 1_190_000,
    });

    const responses = await Promise.all([pay(api, threeBags), pay(api, threeBags)]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    expect(await stockOfGeisha(api)).toBe(0);
  });
});
