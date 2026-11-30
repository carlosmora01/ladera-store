// La cotización de un pedido: cada línea con su precio, las bolsas, el monto de los productos, la tarifa
// base y el envío (una vez por pedido, sin importar cuántas bolsas) y el total. Se calcula con los precios
// actuales del catálogo; al pagar queda congelada en la transacción.
import { Money } from '../../../shared/domain/money.value-object.js';
import { err, ok, type Result } from '../../../shared/domain/result.js';
import { BASE_FEE_IN_CENTS, DELIVERY_FEE_IN_CENTS, MAX_COFFEES_PER_ORDER } from './checkout.constants.js';
import {
  invalidOrder,
  outOfStock,
  productNotFound,
  type InvalidOrder,
  type OutOfStock,
  type ProductNotFound,
  type StockShortage,
} from './checkout.errors.js';
import type { OrderLine } from './order-line.value-object.js';

/** Lo que checkout necesita saber de un producto del catálogo para cotizar. */
export interface CatalogItem {
  readonly productId: string;
  readonly name: string;
  readonly priceInCents: number;
  readonly stock: number;
}

export interface QuoteLine {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPrice: Money;
  readonly lineTotal: Money;
}

export interface QuoteLineSnapshot {
  readonly productId: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitPriceInCents: number;
  readonly lineTotalInCents: number;
}

export interface QuoteSnapshot {
  readonly lines: readonly QuoteLineSnapshot[];
  readonly bags: number;
  readonly productAmountInCents: number;
  readonly baseFeeInCents: number;
  readonly deliveryFeeInCents: number;
  readonly totalInCents: number;
}

/** De 1 a `MAX_COFFEES_PER_ORDER` líneas y ningún café repetido. */
export function checkOrderLines(lines: readonly OrderLine[]): Result<readonly OrderLine[], InvalidOrder> {
  if (lines.length < 1 || lines.length > MAX_COFFEES_PER_ORDER) {
    return err(
      invalidOrder('items', `An order needs from 1 to ${String(MAX_COFFEES_PER_ORDER)} different coffees.`),
    );
  }
  if (new Set(lines.map((line) => line.productId)).size !== lines.length) {
    return err(invalidOrder('items', 'A coffee can appear only once in an order.'));
  }
  return ok(lines);
}

export class Quote {
  private constructor(
    readonly lines: readonly QuoteLine[],
    readonly bags: number,
    readonly productAmount: Money,
    readonly baseFee: Money,
    readonly deliveryFee: Money,
    readonly total: Money,
  ) {}

  static calculate(
    lines: readonly OrderLine[],
    items: readonly CatalogItem[],
  ): Result<Quote, InvalidOrder | ProductNotFound | OutOfStock> {
    const checked = checkOrderLines(lines);
    if (!checked.ok) return checked;

    const catalog = new Map(items.map((item) => [item.productId, item]));
    const quoted: QuoteLine[] = [];
    const shortages: StockShortage[] = [];
    for (const line of lines) {
      const item = catalog.get(line.productId);
      if (item === undefined) return err(productNotFound(line.productId));
      if (line.quantity > item.stock) shortages.push({ productId: item.productId, available: item.stock });
      const unitPrice = Money.ofCents(item.priceInCents);
      quoted.push({
        productId: item.productId,
        name: item.name,
        quantity: line.quantity,
        unitPrice,
        lineTotal: unitPrice.times(line.quantity),
      });
    }
    if (shortages.length > 0) return err(outOfStock(shortages));

    const productAmount = quoted.reduce((sum, quotedLine) => sum.add(quotedLine.lineTotal), Money.zero);
    const baseFee = Money.ofCents(BASE_FEE_IN_CENTS);
    const deliveryFee = Money.ofCents(DELIVERY_FEE_IN_CENTS);
    const bags = quoted.reduce((sum, quotedLine) => sum + quotedLine.quantity, 0);
    return ok(
      new Quote(
        quoted,
        bags,
        productAmount,
        baseFee,
        deliveryFee,
        productAmount.add(baseFee).add(deliveryFee),
      ),
    );
  }

  /** Reconstruye una cotización guardada. Los montos son los congelados: no se recalculan. */
  static restore(snapshot: QuoteSnapshot): Quote {
    return new Quote(
      snapshot.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        quantity: line.quantity,
        unitPrice: Money.ofCents(line.unitPriceInCents),
        lineTotal: Money.ofCents(line.lineTotalInCents),
      })),
      snapshot.bags,
      Money.ofCents(snapshot.productAmountInCents),
      Money.ofCents(snapshot.baseFeeInCents),
      Money.ofCents(snapshot.deliveryFeeInCents),
      Money.ofCents(snapshot.totalInCents),
    );
  }

  toSnapshot(): QuoteSnapshot {
    return {
      lines: this.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        quantity: line.quantity,
        unitPriceInCents: line.unitPrice.amountInCents,
        lineTotalInCents: line.lineTotal.amountInCents,
      })),
      bags: this.bags,
      productAmountInCents: this.productAmount.amountInCents,
      baseFeeInCents: this.baseFee.amountInCents,
      deliveryFeeInCents: this.deliveryFee.amountInCents,
      totalInCents: this.total.amountInCents,
    };
  }
}
