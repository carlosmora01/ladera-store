import { buildContainer } from '../../composition/container.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';
import { createDocumentClient } from '../../shared/infrastructure/dynamodb/dynamo.client.js';
import { DynamoDemoPurger } from './dynamo-demo.purger.js';
import type { DemoTable, ResetTarget } from './reset-demo.types.js';

// El stock se repone con el caso de uso del catálogo; de esta configuración solo cuentan la región y la tabla.
export async function connectToDynamo(target: ResetTarget): Promise<DemoTable> {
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
