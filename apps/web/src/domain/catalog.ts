export type CoffeeProcess = 'Lavado' | 'Honey' | 'Natural' | 'Anaeróbico';

export interface Product {
  id: string;
  name: string;
  region: string;
  origin: string;
  description: string;
  notes: readonly string[];
  altitudeMeters: number;
  process: CoffeeProcess;
  presentationGrams: number;
  lot: string;
  lotSize: number;
  stock: number;
  priceInCents: number;
  /** Ruta de la foto del café. */
  image: string;
  isNewLot: boolean;
}

export const MAX_BAGS_PER_COFFEE = 5;

export const MAX_COFFEES_PER_ORDER = 6;

export const PROCESSES: readonly CoffeeProcess[] = ['Lavado', 'Honey', 'Natural', 'Anaeróbico'];

export const findProduct = (products: readonly Product[], id: string): Product | undefined =>
  products.find((product) => product.id === id);

const withThousands = (value: number): string => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** 1750 -> "1.750 m" */
export const formatAltitude = (meters: number): string => `${withThousands(meters)} m`;

/** 340 -> "340 g" */
export const formatPresentation = (grams: number): string => `${withThousands(grams)} g`;
