import type { Product } from './product.entity.js';

// Por punto de código, como DynamoDB ordena la llave de ordenamiento.
export const compareProductsById = (a: Product, b: Product): number =>
  a.id < b.id ? -1 : Number(a.id > b.id);
