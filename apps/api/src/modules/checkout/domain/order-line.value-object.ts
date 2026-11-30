// Una línea del pedido: un café y cuántas bolsas, de 1 a MAX_BAGS_PER_COFFEE. Es un objeto de valor de solo
// datos: un `interface` con una fábrica del mismo nombre que valida.
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { MAX_BAGS_PER_COFFEE } from './checkout.constants.js';
import { invalidOrder, type InvalidOrder } from './checkout.errors.js';

export interface OrderLine {
  readonly productId: string;
  readonly quantity: number;
}

export const OrderLine = {
  create(input: { productId: string; quantity: number }): Result<OrderLine, InvalidOrder> {
    if (input.productId.trim() === '') {
      return err(invalidOrder('productId', 'The coffee is required.'));
    }
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_BAGS_PER_COFFEE) {
      return err(
        invalidOrder(
          'quantity',
          `Bags per coffee must be a whole number from 1 to ${String(MAX_BAGS_PER_COFFEE)}.`,
        ),
      );
    }
    return ok({ productId: input.productId, quantity: input.quantity });
  },
};
