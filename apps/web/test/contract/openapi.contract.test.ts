import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { COLOMBIA_REGIONS } from '../../../api/src/modules/checkout/domain/colombia-regions.constants';
import { CITY_REGION, REGIONS } from '../../src/domain/places';
import { FIELD_MAX_LENGTH } from '../../src/domain/validation';
import { toStoreApiErrorCode } from '../../src/ports/port.errors';

interface Schema {
  maxLength?: number;
  properties?: Record<string, Schema>;
}
interface Operation {
  requestBody?: { content: { 'application/json': { schema: Schema } } };
  responses: Record<string, { description?: string }>;
}

const document = JSON.parse(readFileSync(resolve(__dirname, '../../../api/openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, Operation>>;
};

const operation = (path: string, method: string): Operation => {
  const found = document.paths[path]?.[method];
  if (found === undefined) throw new Error(`The OpenAPI document has no ${method} ${path}.`);
  return found;
};

const property = (schema: Schema | undefined, ...path: string[]): Schema => {
  const found = path.reduce<Schema | undefined>((current, name) => current?.properties?.[name], schema);
  if (found === undefined) throw new Error(`The schema has no ${path.join('.')}.`);
  return found;
};

describe('the web against openapi.json', () => {
  it('the departments are the ones the API accepts, with the same names', () => {
    expect([...REGIONS].sort()).toEqual([...COLOMBIA_REGIONS].sort());
    expect(REGIONS).toContain('Bogotá D. C.');
  });

  it('every city of the list belongs to a department the API accepts', () => {
    for (const [city, region] of Object.entries(CITY_REGION)) {
      expect({ city, accepted: COLOMBIA_REGIONS.includes(region) }).toEqual({ city, accepted: true });
    }
  });

  it('the limits of the delivery form fit inside the limits of the API', () => {
    const body = operation('/api/v1/transactions', 'post').requestBody?.content['application/json'].schema;
    const limit = (...path: string[]) => property(body, ...path).maxLength ?? Number.POSITIVE_INFINITY;

    expect(limit('customer', 'fullName')).toBeGreaterThanOrEqual(FIELD_MAX_LENGTH.fullName);
    expect(limit('customer', 'email')).toBeGreaterThanOrEqual(FIELD_MAX_LENGTH.email);
    expect(limit('shipping', 'address')).toBeGreaterThanOrEqual(FIELD_MAX_LENGTH.address);
    expect(limit('shipping', 'addressDetail')).toBeGreaterThanOrEqual(FIELD_MAX_LENGTH.addressDetail);
    expect(limit('shipping', 'city')).toBeGreaterThanOrEqual(FIELD_MAX_LENGTH.city);
    expect(limit('shipping', 'region')).toBeGreaterThanOrEqual(
      Math.max(...REGIONS.map((name) => name.length)),
    );
  });

  it('the web knows every error code the OpenAPI documents for its endpoints', () => {
    // MALFORMED_JSON no puede salir de la web: siempre manda JSON.
    const neverFromTheWeb = new Set(['MALFORMED_JSON']);
    const documented = Object.entries(document.paths)
      .filter(([path]) => !path.includes('/webhooks/'))
      .flatMap(([, methods]) => Object.values(methods))
      .flatMap((call) => Object.entries(call.responses))
      .filter(([status]) => Number(status) >= 400)
      .flatMap(([, response]) => response.description?.match(/\b[A-Z]{3,}(?:_[A-Z]+)+\b/g) ?? []);

    expect(new Set(documented).size).toBeGreaterThan(5);
    for (const code of new Set(documented)) {
      if (neverFromTheWeb.has(code)) continue;
      expect({ code, known: toStoreApiErrorCode(code) !== 'UNKNOWN' }).toEqual({ code, known: true });
    }
  });
});
