import { AsyncResult, err, ok, type Result } from '../../../../shared/domain/result.js';
import { transactionNotFound, type TransactionNotFound } from '../../domain/checkout.errors.js';
import { normalizeEmail } from '../../domain/customer-contact.format.js';
import { Reference } from '../../domain/reference.value-object.js';
import type { StoredTransaction, TransactionRepository } from '../ports/transaction-repository.port.js';
import { toOwnerTransactionView } from '../views/transaction.view.js';
import type { OwnerTransactionView } from '../views/transaction.view.types.js';

/** «Mi pedido»: por referencia y correo; un correo que no coincide responde como una referencia que no existe. */
export class LookUpTransaction {
  constructor(private readonly transactions: TransactionRepository) {}

  execute(input: {
    reference: string;
    email: string;
  }): AsyncResult<OwnerTransactionView, TransactionNotFound> {
    return AsyncResult.from(this.find(input)).map(toOwnerTransactionView);
  }

  private async find({
    reference,
    email,
  }: {
    reference: string;
    email: string;
  }): Promise<Result<StoredTransaction, TransactionNotFound>> {
    const parsed = Reference.parse(reference);
    const stored = parsed.ok ? await this.transactions.findByReference(parsed.value.value) : null;
    const isOwner = stored?.transaction.customer.email === normalizeEmail(email);
    return stored !== null && isOwner ? ok(stored) : err(transactionNotFound());
  }
}
