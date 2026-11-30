import { describe, expect, it } from '@jest/globals';
import type { ZodType } from 'zod';

import {
  lookUpRequestSchema,
  placeOrderBodySchema,
  quoteRequestSchema,
} from '../../../../../../src/modules/checkout/adapters/in/http/order.dto.js';
import {
  LOOK_UP_EXAMPLES,
  PLACE_ORDER_EXAMPLES,
  QUOTE_EXAMPLES,
} from '../../../../../../src/modules/checkout/adapters/in/http/order.examples.constants.js';

describe('the request examples of the OpenAPI document', () => {
  it.each<[string, ZodType, unknown]>([
    ['quote', quoteRequestSchema, QUOTE_EXAMPLES.oneBag.value],
    ['place order', placeOrderBodySchema, PLACE_ORDER_EXAMPLES.oneBag.value],
    ['look up', lookUpRequestSchema, LOOK_UP_EXAMPLES.byReference.value],
  ])('%s is a valid body', (_name, schema, example) => {
    expect(schema.safeParse(example).success).toBe(true);
  });
});
