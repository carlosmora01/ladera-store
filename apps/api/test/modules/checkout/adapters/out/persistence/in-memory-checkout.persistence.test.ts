import { describeCustomerRepositoryContract } from './customer-repository.contract.js';
import { describeEntityTypeContract } from './entity-type.contract.js';
import { inMemoryPersistence } from './persistence.fixtures.js';
import { describeTransactionRepositoryContract } from './transaction-repository.contract.js';

describeTransactionRepositoryContract('InMemoryTransactionRepository', inMemoryPersistence);
describeCustomerRepositoryContract('InMemoryCustomerRepository', inMemoryPersistence);
describeEntityTypeContract('In-memory checkout items', inMemoryPersistence);
