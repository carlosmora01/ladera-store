import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  BASE_TIME,
  HOUR_MS,
  aPlacedTransaction,
  anIdempotency,
  place,
  type CheckoutPersistenceFixture,
} from './persistence.fixtures.js';

const emailOf = (): string => `${randomUUID()}@example.com`;

/** La misma batería contra cada implementación de `CustomerRepository`. */
export function describeCustomerRepositoryContract(
  name: string,
  factory: () => CheckoutPersistenceFixture,
): void {
  describe(`${name} (customer repository contract)`, () => {
    let fixture: CheckoutPersistenceFixture;

    beforeEach(() => {
      fixture = factory();
    });

    async function upsert(customer: Parameters<typeof fixture.customers.stageUpsert>[1]): Promise<void> {
      const batch = fixture.unitOfWork.begin();
      fixture.customers.stageUpsert(batch, customer);
      expect(await batch.commit()).toEqual({ ok: true, value: undefined });
    }

    it('customer upsert keeps the first customerId and firstPurchaseAt', async () => {
      const email = emailOf();
      const first = new Date(BASE_TIME);
      const second = new Date(BASE_TIME.getTime() + HOUR_MS);

      await upsert({
        customerId: 'CUS-first',
        email,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: first,
      });
      await upsert({
        customerId: 'CUS-second',
        email,
        fullName: 'Ana M. Torres',
        phone: '3109876543',
        at: second,
      });

      expect(await fixture.readCustomer(email)).toMatchObject({
        customerId: 'CUS-first',
        email,
        fullName: 'Ana M. Torres',
        phone: '3109876543',
        firstPurchaseAt: first.toISOString(),
        lastPurchaseAt: second.toISOString(),
      });
    });

    it('customer upsert creates a customer that did not exist', async () => {
      const email = emailOf();
      expect(await fixture.readCustomer(email)).toBeNull();

      await upsert({
        customerId: 'CUS-new',
        email,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: BASE_TIME,
      });

      expect(await fixture.readCustomer(email)).toMatchObject({
        customerId: 'CUS-new',
        firstPurchaseAt: BASE_TIME.toISOString(),
        lastPurchaseAt: BASE_TIME.toISOString(),
      });
    });

    it('customers are kept apart by email', async () => {
      const [one, other] = [emailOf(), emailOf()];

      await upsert({
        customerId: 'CUS-one',
        email: one,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: BASE_TIME,
      });
      await upsert({
        customerId: 'CUS-other',
        email: other,
        fullName: 'Luis Rojas',
        phone: '3017654321',
        at: BASE_TIME,
      });

      expect(await fixture.readCustomer(one)).toMatchObject({ customerId: 'CUS-one' });
      expect(await fixture.readCustomer(other)).toMatchObject({ customerId: 'CUS-other' });
    });

    it('the customer is written together with the placement or not at all', async () => {
      const email = emailOf();
      const key = randomUUID();
      const placed = aPlacedTransaction();
      await place(fixture, placed, anIdempotency(placed, { key }));

      // Una clave de idempotencia repetida hace fallar el lote: el cliente tampoco se guarda.
      const rejected = aPlacedTransaction();
      const failing = fixture.unitOfWork.begin();
      fixture.transactions.stagePlacement(failing, {
        transaction: rejected,
        idempotency: anIdempotency(rejected, { key }),
      });
      fixture.customers.stageUpsert(failing, {
        customerId: 'CUS-1',
        email,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: BASE_TIME,
      });
      expect((await failing.commit()).ok).toBe(false);
      expect(await fixture.readCustomer(email)).toBeNull();

      const working = fixture.unitOfWork.begin();
      const accepted = aPlacedTransaction();
      fixture.transactions.stagePlacement(working, {
        transaction: accepted,
        idempotency: anIdempotency(accepted),
      });
      fixture.customers.stageUpsert(working, {
        customerId: 'CUS-1',
        email,
        fullName: 'Ana Torres',
        phone: '3001234567',
        at: BASE_TIME,
      });
      expect((await working.commit()).ok).toBe(true);
      expect(await fixture.readCustomer(email)).toMatchObject({ customerId: 'CUS-1' });
      expect((await fixture.transactions.findById(accepted.id))?.transaction.id).toBe(accepted.id);
    });
  });
}
