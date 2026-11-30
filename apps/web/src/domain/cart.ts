import { MAX_BAGS_PER_COFFEE, type Product } from './catalog';

export interface CartLine {
  productId: string;
  quantity: number;
}

export interface PricedLine extends CartLine {
  product: Product;
  lineTotalInCents: number;
}

export interface Adjustment {
  productId: string;
  name: string;
  from: number;
  to: number;
}

export interface Shortage {
  productId: string;
  available: number;
}

const limitFor = (stock: number): number => Math.max(0, Math.min(stock, MAX_BAGS_PER_COFFEE));

/** Cuántas bolsas más se pueden agregar de un café. */
export const maxAddable = (stock: number, inCart: number): number => Math.max(0, limitFor(stock) - inCart);

export const removeLine = (lines: readonly CartLine[], productId: string): CartLine[] =>
  lines.filter((line) => line.productId !== productId);

const toWholeQuantity = (quantity: number): number => (Number.isFinite(quantity) ? Math.floor(quantity) : 0);

export function setLineQuantity(
  lines: readonly CartLine[],
  productId: string,
  quantity: number,
  stock: number,
): CartLine[] {
  const capped = Math.min(toWholeQuantity(quantity), limitFor(stock));
  if (capped <= 0) return removeLine(lines, productId);
  const exists = lines.some((line) => line.productId === productId);
  return exists
    ? lines.map((line) => (line.productId === productId ? { ...line, quantity: capped } : line))
    : [...lines, { productId, quantity: capped }];
}

export const quantityInCart = (lines: readonly CartLine[], productId: string): number =>
  lines.find((line) => line.productId === productId)?.quantity ?? 0;

export function addToCart(
  lines: readonly CartLine[],
  productId: string,
  quantity: number,
  stock: number,
): CartLine[] {
  return setLineQuantity(
    lines,
    productId,
    quantityInCart(lines, productId) + toWholeQuantity(quantity),
    stock,
  );
}

export const cartCount = (lines: readonly CartLine[]): number =>
  lines.reduce((sum, line) => sum + line.quantity, 0);

/** Quita lo comprado y conserva lo que se agregó después. */
export function subtractLines(lines: readonly CartLine[], bought: readonly CartLine[]): CartLine[] {
  return lines
    .map((line) => ({ ...line, quantity: line.quantity - quantityInCart(bought, line.productId) }))
    .filter((line) => line.quantity > 0);
}

/** Une las líneas con el catálogo; ignora los cafés que ya no existen. */
export function priceCart(lines: readonly CartLine[], products: readonly Product[]): PricedLine[] {
  return lines.flatMap((line) => {
    const product = products.find((candidate) => candidate.id === line.productId);
    return product ? [{ ...line, product, lineTotalInCents: product.priceInCents * line.quantity }] : [];
  });
}

/** Baja las líneas al stock del catálogo y dice qué cambió. */
export function reconcileWithStock(
  lines: readonly CartLine[],
  products: readonly Product[],
): { lines: CartLine[]; adjusted: Adjustment[] } {
  const adjusted: Adjustment[] = [];
  const next = lines.flatMap((line) => {
    const product = products.find((candidate) => candidate.id === line.productId);
    if (!product) return [];
    const allowed = Math.min(line.quantity, limitFor(product.stock));
    if (allowed !== line.quantity) {
      adjusted.push({ productId: line.productId, name: product.name, from: line.quantity, to: allowed });
    }
    return allowed > 0 ? [{ ...line, quantity: allowed }] : [];
  });
  return { lines: next, adjusted };
}

/** Baja las líneas a lo que el API dice que queda; nunca las sube. */
export function applyShortages(
  lines: readonly CartLine[],
  shortages: readonly Shortage[],
  products: readonly Product[],
): { lines: CartLine[]; adjusted: Adjustment[] } {
  const adjusted: Adjustment[] = [];
  const next = lines.flatMap((line) => {
    const shortage = shortages.find((candidate) => candidate.productId === line.productId);
    if (!shortage) return [line];
    const allowed = Math.min(line.quantity, Math.max(0, shortage.available));
    if (allowed !== line.quantity) {
      const name = products.find((candidate) => candidate.id === line.productId)?.name ?? line.productId;
      adjusted.push({ productId: line.productId, name, from: line.quantity, to: allowed });
    }
    return allowed > 0 ? [{ ...line, quantity: allowed }] : [];
  });
  return { lines: next, adjusted };
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function describeAdjustments(adjusted: readonly Adjustment[]): string {
  const sentences = adjusted.map((adjustment) =>
    adjustment.to === 0
      ? `${adjustment.name} se agotó.`
      : `de ${adjustment.name} solo ${adjustment.to === 1 ? 'queda 1 bolsa' : `quedan ${adjustment.to} bolsas`}.`,
  );
  const [first, ...rest] = sentences;
  return first === undefined ? '' : [`Ajustamos tu pedido: ${first}`, ...rest.map(capitalize)].join(' ');
}

/** "3 cafés, 5 bolsas" o "Geisha, 1 bolsa" */
export function describeOrder(lines: readonly PricedLine[]): string {
  const bags = cartCount(lines);
  const bagsText = `${bags} ${bags === 1 ? 'bolsa' : 'bolsas'}`;
  const [only] = lines;
  return lines.length === 1 && only
    ? `${only.product.name}, ${bagsText}`
    : `${lines.length} cafés, ${bagsText}`;
}
