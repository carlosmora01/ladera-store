import { describe, expect, it } from '@jest/globals';

import {
  ownerTransactionViewSchema,
  publicTransactionViewSchema,
} from '../../../../../../src/modules/checkout/adapters/in/http/transaction.dto.js';
import { REFERENCE_ALPHABET } from '../../../../../../src/modules/checkout/domain/reference.value-object.js';

const referenceSchema = publicTransactionViewSchema.shape.reference;
const cardSchema = ownerTransactionViewSchema.shape.card;

describe('transaction response schemas', () => {
  it('pin the reference to LAD- and ten characters of the domain alphabet', () => {
    for (const character of REFERENCE_ALPHABET)
      expect(referenceSchema.safeParse(`LAD-${character.repeat(10)}`).success).toBe(true);

    for (const reference of [
      'LAD-7K2Q9DXM4',
      'LAD-7K2Q9DXM4PP',
      'lad-7K2Q9DXM4P',
      'LAD-IIIIIIIIII',
      'LAD-OLU0000000',
    ])
      expect(referenceSchema.safeParse(reference).success).toBe(false);
  });

  it('pin the card last four to four digits', () => {
    expect(cardSchema.safeParse({ brand: 'VISA', last4: '4242' }).success).toBe(true);
    expect(cardSchema.safeParse(null).success).toBe(true);

    for (const last4 of ['424', '42424', '42a2'])
      expect(cardSchema.safeParse({ brand: 'VISA', last4 }).success).toBe(false);
  });
});
