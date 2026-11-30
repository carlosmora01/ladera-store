import { MAX_BAGS_PER_COFFEE } from '../../domain/catalog';

/** Aviso del tope por café; con menos stock que el tope lo explica el medidor. */
export function limitHint(input: {
  stock: number;
  inCart: number;
  quantity: number;
  addable: number;
}): string | null {
  const { stock, inCart, quantity, addable } = input;
  if (stock < MAX_BAGS_PER_COFFEE) return null;
  if (inCart >= MAX_BAGS_PER_COFFEE) {
    return `Ya tienes ${MAX_BAGS_PER_COFFEE} en el carrito, el máximo por café.`;
  }
  if (inCart > 0 && quantity > addable) {
    return `Tienes ${inCart} en el carrito: puedes agregar ${addable} más. Máximo ${MAX_BAGS_PER_COFFEE} por café.`;
  }
  if (quantity >= MAX_BAGS_PER_COFFEE) return `Máximo ${MAX_BAGS_PER_COFFEE} bolsas por café.`;
  return null;
}
