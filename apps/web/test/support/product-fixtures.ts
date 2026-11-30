import type { Product } from '../../src/domain/catalog';

export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'test-coffee',
    name: 'Café de prueba',
    region: 'Huila',
    origin: 'Finca de prueba, Huila',
    description: 'Un café para las pruebas.',
    notes: ['Panela'],
    altitudeMeters: 1750,
    process: 'Lavado',
    presentationGrams: 340,
    lot: '01',
    lotSize: 50,
    stock: 10,
    priceInCents: 5_000_000,
    color: '#f0b23a',
    colorDeep: '#c98a17',
    isNewLot: false,
    ...overrides,
  };
}

export const PINK_BOURBON = makeProduct({
  id: 'pink-bourbon-huila',
  name: 'Pink Bourbon',
  stock: 24,
  priceInCents: 6_800_000,
});

export const GEISHA = makeProduct({
  id: 'geisha-narino',
  name: 'Geisha',
  region: 'Nariño',
  stock: 3,
  priceInCents: 9_600_000,
});

export const CATURRA_NATURAL = makeProduct({
  id: 'caturra-natural-cauca',
  name: 'Caturra Natural',
  region: 'Cauca',
  process: 'Natural',
  stock: 0,
  priceInCents: 6_100_000,
});

export const SIDRA = makeProduct({
  id: 'sidra-antioquia',
  name: 'Sidra',
  region: 'Antioquia',
  process: 'Anaeróbico',
  stock: 12,
  priceInCents: 8_400_000,
  isNewLot: true,
});

export const COFFEES = [PINK_BOURBON, GEISHA, CATURRA_NATURAL, SIDRA];
