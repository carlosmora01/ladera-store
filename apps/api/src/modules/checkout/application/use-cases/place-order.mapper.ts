import type { WriteConflict } from '../../../../shared/application/ports/unit-of-work.port.js';
import type { StockShortage } from '../../domain/checkout.errors.js';
import type { Transaction } from '../../domain/transaction.entity.js';
import type { ChargeRequest } from '../ports/payment-gateway.port.js';
import { STOCK_TAG_PREFIX } from '../ports/stock-reservations.constants.js';
import type { PlaceOrderInput } from './place-order.types.js';

export function shortagesIn(conflicts: WriteConflict['conflicts']): StockShortage[] {
  return conflicts.flatMap(({ tag, current }) => {
    if (!tag.startsWith(STOCK_TAG_PREFIX)) return [];
    const available = current?.stock;
    return [
      {
        productId: tag.slice(STOCK_TAG_PREFIX.length),
        available: typeof available === 'number' ? available : 0,
      },
    ];
  });
}

export function chargeRequestOf(
  transaction: Transaction,
  payment: PlaceOrderInput['payment'],
): ChargeRequest {
  const { email, fullName, phone } = transaction.customer;
  return {
    reference: transaction.reference.value,
    amountInCents: transaction.quote.total.amountInCents,
    customer: { email, fullName, phone },
    cardToken: payment.cardToken,
    installments: transaction.installments,
    acceptanceToken: payment.acceptanceToken,
    personalAuthToken: payment.personalAuthToken,
  };
}
