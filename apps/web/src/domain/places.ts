export const REGIONS: readonly string[] = [
  'Amazonas',
  'Antioquia',
  'Arauca',
  'Atlántico',
  'Bogotá D. C.',
  'Bolívar',
  'Boyacá',
  'Caldas',
  'Caquetá',
  'Casanare',
  'Cauca',
  'Cesar',
  'Chocó',
  'Córdoba',
  'Cundinamarca',
  'Guainía',
  'Guaviare',
  'Huila',
  'La Guajira',
  'Magdalena',
  'Meta',
  'Nariño',
  'Norte de Santander',
  'Putumayo',
  'Quindío',
  'Risaralda',
  'San Andrés y Providencia',
  'Santander',
  'Sucre',
  'Tolima',
  'Valle del Cauca',
  'Vaupés',
  'Vichada',
];

export const CITY_REGION: Readonly<Record<string, string>> = {
  Bogotá: 'Bogotá D. C.',
  Medellín: 'Antioquia',
  Envigado: 'Antioquia',
  Bello: 'Antioquia',
  Itagüí: 'Antioquia',
  Rionegro: 'Antioquia',
  Cali: 'Valle del Cauca',
  Palmira: 'Valle del Cauca',
  Buenaventura: 'Valle del Cauca',
  Barranquilla: 'Atlántico',
  Soledad: 'Atlántico',
  Cartagena: 'Bolívar',
  Bucaramanga: 'Santander',
  Floridablanca: 'Santander',
  Girón: 'Santander',
  Pereira: 'Risaralda',
  Dosquebradas: 'Risaralda',
  Manizales: 'Caldas',
  Armenia: 'Quindío',
  Ibagué: 'Tolima',
  Neiva: 'Huila',
  Pitalito: 'Huila',
  Pasto: 'Nariño',
  Popayán: 'Cauca',
  'Santa Marta': 'Magdalena',
  Villavicencio: 'Meta',
  Cúcuta: 'Norte de Santander',
  Tunja: 'Boyacá',
  Montería: 'Córdoba',
  Sincelejo: 'Sucre',
  Valledupar: 'Cesar',
  Riohacha: 'La Guajira',
  Quibdó: 'Chocó',
  Florencia: 'Caquetá',
  Yopal: 'Casanare',
  Arauca: 'Arauca',
  Leticia: 'Amazonas',
  'San Andrés': 'San Andrés y Providencia',
  Mocoa: 'Putumayo',
  Soacha: 'Cundinamarca',
  Chía: 'Cundinamarca',
  Zipaquirá: 'Cundinamarca',
};

export const CITIES: readonly string[] = Object.keys(CITY_REGION).sort((a, b) => a.localeCompare(b, 'es'));

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/** "medellin" -> "Medellín". Ignora tildes y mayúsculas. */
export function canonicalCity(city: string): string | null {
  const key = normalize(city);
  return CITIES.find((candidate) => normalize(candidate) === key) ?? null;
}

/** "medellin" -> "Antioquia". */
export function regionForCity(city: string): string | null {
  const match = canonicalCity(city);
  return match === null ? null : (CITY_REGION[match] ?? null);
}
