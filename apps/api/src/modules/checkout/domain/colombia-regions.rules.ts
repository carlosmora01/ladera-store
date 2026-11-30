import { COLOMBIA_REGIONS } from './colombia-regions.constants.js';

export function isColombiaRegion(name: string): boolean {
  return COLOMBIA_REGIONS.includes(name);
}
