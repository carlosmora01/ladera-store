import type { Notifier } from '../../src/modules/checkout/application/ports/notifier.port.js';
import type { TransactionStatus } from '../../src/modules/checkout/domain/transaction-settlement.types.js';

/** Notificador de pruebas: guarda los avisos y puede fallar cuando la prueba lo pida. */
export class MemoryNotifier implements Notifier {
  readonly events: { transactionId: string; status: TransactionStatus }[] = [];
  failing = false;

  transactionSettled(event: { transactionId: string; status: TransactionStatus }): Promise<void> {
    if (this.failing) return Promise.reject(new Error('The notifier is down'));
    this.events.push(event);
    return Promise.resolve();
  }
}
