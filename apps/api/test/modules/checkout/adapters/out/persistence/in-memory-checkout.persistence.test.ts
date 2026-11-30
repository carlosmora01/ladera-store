import { describeCustomerRepositoryContract } from './customer-repository.contract.js';
import { inMemoryPersistence } from './persistence.fixtures.js';
import { describeTransactionRepositoryContract } from './transaction-repository.contract.js';

describeTransactionRepositoryContract('InMemoryTransactionRepository', inMemoryPersistence);
describeCustomerRepositoryContract('InMemoryCustomerRepository', inMemoryPersistence);
