import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  chargeKey,
  customerKey,
  deliveryKey,
  idempotencyKey,
  referenceKey,
  transactionKey,
} from '../../../../../../src/modules/checkout/adapters/out/persistence/checkout.keys.js';
import type { Key } from '../../../../../../src/shared/infrastructure/dynamodb/table.types.js';
import { LATER } from '../../../domain/checkout.fixtures.js';
import {
  BASE_TIME,
  aDelivery,
  aPlacedTransaction,
  anIdempotency,
  commitCharge,
  commitSettlement,
  settled,
  type CheckoutPersistenceFixture,
} from './persistence.fixtures.js';

const CARD = { brand: 'VISA', last4: '4242' } as const;

// En memoria la lectura lanza; en DynamoDB rechaza la promesa: así las dos se comparan igual.
const read = <T>(query: () => Promise<T>): Promise<T> => Promise.resolve().then(query);

/** Cada ítem del pedido dice qué es en `entityType`, y una lectura rechaza el que no lo dice bien. */
export function describeEntityTypeContract(name: string, factory: () => CheckoutPersistenceFixture): void {
  describe(`${name} (entity type contract)`, () => {
    let fixture: CheckoutPersistenceFixture;

    beforeEach(() => {
      fixture = factory();
    });

    // Un pedido completo: confirmado con su cliente, cobrado y aprobado con entrega.
    async function storeAnOrder() {
      const pending = aPlacedTransaction();
      const idempotency = anIdempotency(pending);
      const email = `${randomUUID()}@example.com`;
      const batch = fixture.unitOfWork.begin();
      fixture.transactions.stagePlacement(batch, { transaction: pending, idempotency });
      fixture.customers.stageUpsert(batch, {
        customerId: 'CUS-1',
        email,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: BASE_TIME,
      });
      expect((await batch.commit()).ok).toBe(true);
      const chargeId = `ch-${pending.id}`;
      const charged = pending.withCharge({ chargeId, card: CARD }, LATER);
      expect((await commitCharge(fixture, charged)).ok).toBe(true);
      const approved = settled(charged, { status: 'APPROVED', closedBy: 'gateway' });
      expect((await commitSettlement(fixture, approved, charged.version, aDelivery(pending))).ok).toBe(true);
      return { transaction: pending, idempotency, email, chargeId };
    }

    async function corrupt(key: Key, entityType: string | undefined): Promise<void> {
      const item = Object.entries((await fixture.readItem(key)) ?? {}).filter(
        ([attr]) => attr !== 'entityType',
      );
      await fixture.putItem({
        ...Object.fromEntries(item),
        ...(entityType === undefined ? {} : { entityType }),
      });
    }

    it('every item of an order carries its entity type', async () => {
      const { transaction, idempotency, email, chargeId } = await storeAnOrder();

      const expected: [Key, string][] = [
        [transactionKey(transaction.id), 'Transaction'],
        [deliveryKey(transaction.id), 'Delivery'],
        [referenceKey(transaction.reference.value), 'Reference'],
        [chargeKey(chargeId), 'Charge'],
        [idempotencyKey(idempotency.key), 'Idempotency'],
        [customerKey(email), 'Customer'],
      ];
      for (const [key, entityType] of expected)
        expect(await fixture.readItem(key)).toMatchObject({ ...key, entityType });
    });

    it.each([
      ['a wrong', 'Product'],
      ['a missing', undefined],
    ])('reads refuse an item with %s entity type', async (_case, entityType) => {
      const { transaction, idempotency, chargeId } = await storeAnOrder();
      const reference = transaction.reference.value;

      await corrupt(deliveryKey(transaction.id), entityType);
      await expect(read(() => fixture.transactions.findById(transaction.id))).rejects.toThrow('entityType');
      await corrupt(transactionKey(transaction.id), entityType);
      await expect(read(() => fixture.transactions.findById(transaction.id))).rejects.toThrow('entityType');
      await corrupt(referenceKey(reference), entityType);
      await expect(read(() => fixture.transactions.findByReference(reference))).rejects.toThrow('entityType');
      await corrupt(chargeKey(chargeId), entityType);
      await expect(read(() => fixture.transactions.findByChargeId(chargeId))).rejects.toThrow('entityType');
      await corrupt(idempotencyKey(idempotency.key), entityType);
      await expect(
        read(() => fixture.transactions.findIdempotency(idempotency.key, BASE_TIME)),
      ).rejects.toThrow('entityType');
    });

    it('a reference is not read as a charge, nor a charge as a reference', async () => {
      const { transaction, chargeId } = await storeAnOrder();
      const reference = transaction.reference.value;

      await corrupt(referenceKey(reference), 'Charge');
      await corrupt(chargeKey(chargeId), 'Reference');

      await expect(read(() => fixture.transactions.findByReference(reference))).rejects.toThrow('entityType');
      await expect(read(() => fixture.transactions.findByChargeId(chargeId))).rejects.toThrow('entityType');
    });
  });
}
