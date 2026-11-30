import type { COFFEE_PROCESSES } from './catalog.constants.js';

export type CoffeeProcess = (typeof COFFEE_PROCESSES)[number];

export interface ProductSnapshot {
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
  /** Lo disponible para vender: baja al apartar y vuelve si el pago no se aprueba. */
  readonly stock: number;
  readonly priceInCents: number;
  /** `/products/<productId>.webp`. */
  readonly image: string;
  readonly isNewLot: boolean;
  readonly description: string;
  readonly version: number;
}
