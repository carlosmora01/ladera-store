export function isPositiveQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity > 0;
}
