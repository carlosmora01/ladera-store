import type { TransactionCustomer } from './transaction.types.js';

// Copia solo los cuatro campos del cliente.
export function pickCustomer(customer: TransactionCustomer): TransactionCustomer {
  return {
    customerId: customer.customerId,
    fullName: customer.fullName,
    email: customer.email,
    phone: customer.phone,
  };
}
