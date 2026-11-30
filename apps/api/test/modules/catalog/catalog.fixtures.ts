import type { ProductSnapshot } from '../../../src/modules/catalog/domain/product.entity.js';

export const GEISHA = 'geisha-narino';
export const SIDRA = 'sidra-antioquia';
export const CATURRA = 'caturra-natural-cauca';

/** Un café de prueba con el stock que pida la prueba. */
export function aProduct(overrides: Partial<ProductSnapshot> = {}): ProductSnapshot {
  return {
    id: GEISHA,
    name: 'Geisha',
    region: 'Nariño',
    origin: 'Finca La Palma, Buesaco, Nariño',
    process: 'Lavado',
    altitudeMeters: 2_100,
    notes: ['Bergamota', 'Durazno', 'Miel'],
    presentationGrams: 340,
    lot: '02',
    lotSize: 30,
    stock: 3,
    priceInCents: 9_600_000,
    palette: { color: '#f2a7b8', colorDeep: '#d47a90' },
    isNewLot: false,
    description: 'Floral y delicado.',
    version: 1,
    ...overrides,
  };
}
