import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  BASE_TIME,
  HOUR_MS,
  aPlacedTransaction,
  anIdempotency,
  place,
  type CheckoutPersistenceFixture,
} from './persistence.fixtures.js';

/** Lo que pasa al confirmar un pedido: qué se escribe y qué condición lo detiene. */
export function describeTransactionPlacementContract(
  name: string,
  factory: () => CheckoutPersistenceFixture,
): void {
  describe(`${name} (transaction placement contract)`, () => {
    let fixture: CheckoutPersistenceFixture;

    beforeEach(() => {
      fixture = factory();
    });

    it('placement writes the transaction, its reference and its idempotency key, or nothing', async () => {
      const transaction = aPlacedTransaction();
      const idempotency = anIdempotency(transaction);

      expect(await place(fixture, transaction, idempotency)).toEqual({ ok: true, value: undefined });

      const stored = await fixture.transactions.findById(transaction.id);
      expect(stored?.transaction.toSnapshot()).toEqual(transaction.toSnapshot());
      expect(stored?.delivery).toBeNull();
      const byReference = await fixture.transactions.findByReference(transaction.reference.value);
      expect(byReference?.transaction.id).toBe(transaction.id);
      expect(await fixture.transactions.findIdempotency(idempotency.key, BASE_TIME)).toEqual({
        requestHash: idempotency.requestHash,
        transactionId: transaction.id,
      });

      // Una referencia repetida hace fallar todo el lote: ni la transacción ni su clave quedan guardadas.
      const clash = aPlacedTransaction({ reference: transaction.reference.value });
      const clashIdempotency = anIdempotency(clash);
      expect(await place(fixture, clash, clashIdempotency)).toEqual({
        ok: false,
        error: {
          conflicts: [
            { tag: 'reference', current: expect.objectContaining({ transactionId: transaction.id }) },
          ],
        },
      });
      expect(await fixture.transactions.findById(clash.id)).toBeNull();
      expect(await fixture.transactions.findIdempotency(clashIdempotency.key, BASE_TIME)).toBeNull();
    });

    it('a repeated idempotency key fails with tag idempotency', async () => {
      const first = aPlacedTransaction();
      const firstIdempotency = anIdempotency(first);
      await place(fixture, first, firstIdempotency);

      const second = aPlacedTransaction();
      const result = await place(fixture, second, anIdempotency(second, { key: firstIdempotency.key }));

      expect(result).toEqual({
        ok: false,
        error: {
          conflicts: [
            {
              tag: 'idempotency',
              current: expect.objectContaining({
                transactionId: first.id,
                requestHash: firstIdempotency.requestHash,
              }),
            },
          ],
        },
      });
      expect(await fixture.transactions.findById(second.id)).toBeNull();
      expect(await fixture.transactions.findByReference(second.reference.value)).toBeNull();
    });

    it('two placements in parallel with the same idempotency key leave exactly one transaction', async () => {
      const first = aPlacedTransaction();
      const second = aPlacedTransaction();
      const key = anIdempotency(first).key;

      const results = await Promise.all([
        place(fixture, first, anIdempotency(first, { key })),
        place(fixture, second, anIdempotency(second, { key })),
      ]);

      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok)).toEqual([
        { ok: false, error: { conflicts: [{ tag: 'idempotency', current: expect.anything() }] } },
      ]);
      const stored = await Promise.all([first, second].map((t) => fixture.transactions.findById(t.id)));
      expect(stored.filter((found) => found !== null)).toHaveLength(1);
      const winner = results[0].ok ? first : second;
      expect(await fixture.transactions.findIdempotency(key, BASE_TIME)).toMatchObject({
        transactionId: winner.id,
      });
    });

    it('a repeated reference fails with tag reference', async () => {
      const first = aPlacedTransaction();
      await place(fixture, first);

      const result = await place(fixture, aPlacedTransaction({ reference: first.reference.value }));

      expect(result).toEqual({
        ok: false,
        error: {
          conflicts: [{ tag: 'reference', current: expect.objectContaining({ transactionId: first.id }) }],
        },
      });
    });

    it('a repeated transaction id fails with tag transaction', async () => {
      const first = aPlacedTransaction();
      await place(fixture, first);

      const result = await place(fixture, aPlacedTransaction({ id: first.id }));

      expect(result).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'transaction', current: expect.objectContaining({ id: first.id }) }] },
      });
    });

    it('findIdempotency ignores a key that has expired', async () => {
      const transaction = aPlacedTransaction();
      const idempotency = anIdempotency(transaction, { lifetimeMs: HOUR_MS });
      await place(fixture, transaction, idempotency);

      const justBefore = new Date(idempotency.expiresAt.getTime() - 1_000);
      expect(await fixture.transactions.findIdempotency(idempotency.key, justBefore)).not.toBeNull();
      expect(await fixture.transactions.findIdempotency(idempotency.key, idempotency.expiresAt)).toBeNull();
    });

    it('an idempotency key can be used again once it has expired', async () => {
      const first = aPlacedTransaction();
      const key = anIdempotency(first).key;
      await place(fixture, first, anIdempotency(first, { key, lifetimeMs: HOUR_MS }));

      const early = aPlacedTransaction({ createdAt: new Date(BASE_TIME.getTime() + HOUR_MS / 2) });
      const refused = await place(fixture, early, anIdempotency(early, { key }));
      expect(refused.ok).toBe(false);

      const late = aPlacedTransaction({ createdAt: new Date(BASE_TIME.getTime() + 2 * HOUR_MS) });
      expect(await place(fixture, late, anIdempotency(late, { key }))).toEqual({
        ok: true,
        value: undefined,
      });
      expect(await fixture.transactions.findIdempotency(key, late.createdAt)).toEqual({
        requestHash: `hash-${late.id}`,
        transactionId: late.id,
      });
    });
  });
}
