import { describeWithDynamo, useDynamoTable } from '../../../../../support/dynamo-table.js';
import { describeCustomerRepositoryContract } from './customer-repository.contract.js';
import { describeEntityTypeContract } from './entity-type.contract.js';
import { dynamoPersistence } from './persistence.fixtures.js';
import { describeTransactionRepositoryContract } from './transaction-repository.contract.js';

describeWithDynamo('Checkout persistence on DynamoDB Local', () => {
  const table = useDynamoTable();

  describeTransactionRepositoryContract('DynamoTransactionRepository', () => dynamoPersistence(table()));
  describeCustomerRepositoryContract('DynamoCustomerRepository', () => dynamoPersistence(table()));
  describeEntityTypeContract('DynamoDB checkout items', () => dynamoPersistence(table()));
});
