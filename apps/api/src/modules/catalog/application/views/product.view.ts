import type { CoffeeProcess } from '../../domain/product.types.js';

export interface ProductView {
  readonly id: string;
  readonly name: string;
  readonly region: string;
  readonly origin: string;
  readonly process: CoffeeProcess;
  readonly altitudeMeters: number;
  readonly notes: readonly string[];
  readonly presentationGrams: number;
  readonly lot: string;
  readonly lotSize: number;
  readonly stock: number;
  readonly price: { readonly amountInCents: number; readonly currency: 'COP' };
  readonly image: string;
  readonly isNewLot: boolean;
  readonly description: string;
}
