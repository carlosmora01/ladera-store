import { beforeEach, describe, expect, it } from '@jest/globals';

import { LATER, NOW } from '../../../domain/checkout.fixtures.js';
import {
  BASE_TIME,
  aDelivery,
  aPlacedTransaction,
  commitCharge,
  commitSettlement,
  place,
  settled,
  uniqueReference,
  type CheckoutPersistenceFixture,
} from './persistence.fixtures.js';

const CARD = { brand: 'VISA', last4: '4242' } as const;

/** Lo que pasa con una transacción ya confirmada: cobro, resolución, lecturas y consultas. */
export function describeTransactionLifecycleContract(
  name: string,
  factory: () => CheckoutPersistenceFixture,
): void {
  describe(`${name} (transaction lifecycle contract)`, () => {
    let fixture: CheckoutPersistenceFixture;

    beforeEach(() => {
      fixture = factory();
    });

    it('findById returns the delivery once settled', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      expect((await fixture.transactions.findById(pending.id))?.delivery).toBeNull();

      const approved = settled(pending, { status: 'APPROVED', closedBy: 'gateway' });
      const delivery = aDelivery(pending);
      expect(await commitSettlement(fixture, approved, pending.version, delivery)).toEqual({
        ok: true,
        value: undefined,
      });

      const stored = await fixture.transactions.findById(pending.id);
      expect(stored?.transaction.toSnapshot()).toEqual(approved.toSnapshot());
      expect(stored?.delivery?.toSnapshot()).toEqual(delivery.toSnapshot());

      // La anulación posterior reemplaza la entrega por la cancelada.
      const voided = settled(approved, { status: 'VOIDED', closedBy: 'gateway' });
      await commitSettlement(fixture, voided, approved.version, delivery.cancel(LATER));
      expect((await fixture.transactions.findById(pending.id))?.delivery?.status).toBe('CANCELLED');
    });

    it('findByReference and findByChargeId resolve the same transaction', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      const charged = pending.withCharge({ chargeId: `ch-${pending.id}`, card: CARD }, LATER);
      expect(await commitCharge(fixture, charged)).toEqual({ ok: true, value: undefined });

      const byReference = await fixture.transactions.findByReference(pending.reference.value);
      const byCharge = await fixture.transactions.findByChargeId(`ch-${pending.id}`);
      expect(byCharge?.transaction.toSnapshot()).toEqual(byReference?.transaction.toSnapshot());
      expect(byCharge?.transaction.toSnapshot()).toEqual(charged.toSnapshot());
      expect(await fixture.transactions.findByChargeId('ch-unknown')).toBeNull();
      expect(await fixture.transactions.findByReference(uniqueReference())).toBeNull();
      expect(await fixture.transactions.findById('unknown')).toBeNull();
    });

    it('settlement with a stale version fails with tag transaction-version', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      const declined = settled(pending, { status: 'DECLINED', closedBy: 'gateway' });
      await commitSettlement(fixture, declined, pending.version);

      const approved = settled(pending, { status: 'APPROVED', closedBy: 'gateway' });
      const result = await commitSettlement(fixture, approved, pending.version, aDelivery(pending));

      expect(result).toEqual({
        ok: false,
        error: {
          conflicts: [
            { tag: 'transaction-version', current: expect.objectContaining({ version: declined.version }) },
          ],
        },
      });
      const stored = await fixture.transactions.findById(pending.id);
      expect(stored?.transaction.status).toBe('DECLINED');
      expect(stored?.delivery).toBeNull();
    });

    it('settling an unknown transaction fails with tag transaction-version and writes nothing', async () => {
      const ghost = aPlacedTransaction();

      const result = await commitSettlement(
        fixture,
        settled(ghost, { status: 'DECLINED', closedBy: 'gateway' }),
        ghost.version,
      );

      expect(result).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'transaction-version', current: null }] },
      });
      expect(await fixture.transactions.findById(ghost.id)).toBeNull();
    });

    it('recording a charge against a stale version fails with tag transaction-version and stores no charge', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      await commitSettlement(
        fixture,
        settled(pending, { status: 'DECLINED', closedBy: 'gateway' }),
        pending.version,
      );

      const result = await commitCharge(fixture, pending.withCharge({ chargeId: 'ch-stale' }, LATER));

      expect(result).toEqual({
        ok: false,
        error: {
          conflicts: [{ tag: 'transaction-version', current: expect.objectContaining({ version: 2 }) }],
        },
      });
      expect(await fixture.transactions.findByChargeId('ch-stale')).toBeNull();
    });

    it('keeps every field of a transaction that went through a store close and a late approval', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      const charged = pending.withCharge({ chargeId: `ch-${pending.id}`, card: CARD }, NOW);
      await commitCharge(fixture, charged);

      const storeClosed = settled(charged, { status: 'ERROR', closedBy: 'store', reason: 'No reply' });
      await commitSettlement(fixture, storeClosed, charged.version);
      expect((await fixture.transactions.findById(pending.id))?.transaction.toSnapshot()).toEqual(
        storeClosed.toSnapshot(),
      );

      const late = settled(storeClosed, { status: 'APPROVED', closedBy: 'gateway' });
      await commitSettlement(fixture, late, storeClosed.version);
      const snapshot = (await fixture.transactions.findById(pending.id))?.transaction.toSnapshot();
      expect(snapshot).toEqual(late.toSnapshot());
      expect(snapshot).toMatchObject({
        status: 'APPROVED',
        closedBy: 'gateway',
        reason: null,
        stockReserved: true,
        version: 4,
        card: CARD,
      });
    });

    it('listPending returns only pending transactions older than the cutoff, oldest first, up to the limit', async () => {
      // Año propio: las pruebas comparten tabla y la lista de pendientes es global.
      const at = (seconds: number): Date => new Date(Date.UTC(1971, 0, 1, 0, 0, seconds));
      const first = aPlacedTransaction({ createdAt: at(0) });
      const second = aPlacedTransaction({ createdAt: at(1) });
      const third = aPlacedTransaction({ createdAt: at(2) });
      const atCutoff = aPlacedTransaction({ createdAt: at(3) });
      const newer = aPlacedTransaction({ createdAt: at(4) });
      const resolved = aPlacedTransaction({ createdAt: at(0) });
      // En desorden: el índice los entrega por fecha, no por orden de llegada.
      for (const transaction of [newer, third, first, atCutoff, second, resolved]) {
        await place(fixture, transaction);
      }
      await commitSettlement(
        fixture,
        settled(resolved, { status: 'DECLINED', closedBy: 'gateway' }),
        resolved.version,
      );

      const olderThanCutoff = await fixture.transactions.listPending(at(3), 10);
      expect(olderThanCutoff.map(({ id }) => id)).toEqual([first.id, second.id, third.id]);
      expect(olderThanCutoff[0]?.toSnapshot()).toEqual(first.toSnapshot());

      const limited = await fixture.transactions.listPending(at(3), 2);
      expect(limited.map(({ id }) => id)).toEqual([first.id, second.id]);
      // Con el cursor sigue después de la última que ya se vio.
      const afterSecond = await fixture.transactions.listPending(at(3), 2, second);
      expect(afterSecond.map(({ id }) => id)).toEqual([third.id]);
      const afterFirst = await fixture.transactions.listPending(at(3), 10, first);
      expect(afterFirst.map(({ id }) => id)).toEqual([second.id, third.id]);
      expect(await fixture.transactions.listPending(at(3), 10, third)).toEqual([]);
      expect(await fixture.transactions.listPending(at(0), 10)).toEqual([]);
      expect(await fixture.transactions.listPending(at(10), 0)).toEqual([]);
    });

    it('claimGatewayCheck grants one claim per interval', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      const at = (ms: number): Date => new Date(BASE_TIME.getTime() + ms);

      expect(await fixture.transactions.claimGatewayCheck(pending.id, at(0), 5_000)).toBe(true);
      expect(await fixture.transactions.claimGatewayCheck(pending.id, at(1_000), 5_000)).toBe(false);
      expect(await fixture.transactions.claimGatewayCheck(pending.id, at(4_999), 5_000)).toBe(false);
      expect(await fixture.transactions.claimGatewayCheck(pending.id, at(5_000), 5_000)).toBe(true);
      expect(await fixture.transactions.claimGatewayCheck(pending.id, at(6_000), 5_000)).toBe(false);
    });

    it('claimGatewayCheck does not create a transaction that does not exist', async () => {
      expect(await fixture.transactions.claimGatewayCheck('missing', BASE_TIME, 5_000)).toBe(false);
      expect(await fixture.transactions.findById('missing')).toBeNull();
    });

    it('a write to the transaction keeps its last gateway check', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      await fixture.transactions.claimGatewayCheck(pending.id, BASE_TIME, 5_000);

      await commitSettlement(
        fixture,
        settled(pending, { status: 'DECLINED', closedBy: 'gateway' }),
        pending.version,
      );

      const soon = new Date(BASE_TIME.getTime() + 1_000);
      expect(await fixture.transactions.claimGatewayCheck(pending.id, soon, 5_000)).toBe(false);
    });

    it('refuses a settlement whose version is not above the expected one', () => {
      const pending = aPlacedTransaction();
      const batch = fixture.unitOfWork.begin();

      expect(() => {
        fixture.transactions.stageSettlement(batch, {
          transaction: pending,
          expectedVersion: pending.version,
        });
      }).toThrow('version');
      expect(() => {
        fixture.transactions.stageSettlement(batch, { transaction: pending, expectedVersion: 5 });
      }).toThrow('version');
    });

    it('accepts a settlement that jumps more than one version', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      const charged = pending.withCharge({ chargeId: `ch-${pending.id}` }, LATER);
      const approved = settled(charged, { status: 'APPROVED', closedBy: 'gateway' });

      expect(await commitSettlement(fixture, approved, pending.version)).toEqual({
        ok: true,
        value: undefined,
      });

      expect((await fixture.transactions.findById(pending.id))?.transaction.version).toBe(3);
    });

    it('refuses to record a charge and settle the same transaction in one batch', () => {
      const pending = aPlacedTransaction();
      const charged = pending.withCharge({ chargeId: 'ch-1' }, LATER);
      const approved = settled(charged, { status: 'APPROVED', closedBy: 'gateway' });
      const batch = fixture.unitOfWork.begin();
      fixture.transactions.stageChargeRecorded(batch, charged);

      expect(() => {
        fixture.transactions.stageSettlement(batch, {
          transaction: approved,
          expectedVersion: charged.version,
        });
      }).toThrow('same key');
    });

    it('refuses to record a charge on a transaction that has no charge id', () => {
      const batch = fixture.unitOfWork.begin();

      expect(() => {
        fixture.transactions.stageChargeRecorded(batch, aPlacedTransaction());
      }).toThrow('charge id');
    });

    it('stores the card as brand and last 4 only, and never a token', async () => {
      const pending = aPlacedTransaction();
      await place(fixture, pending);
      await commitCharge(fixture, pending.withCharge({ chargeId: `ch-${pending.id}`, card: CARD }, LATER));

      const items = await fixture.storedItems();

      expect(items.find((item) => item.id === pending.id)?.card).toEqual(CARD);
      expect(
        attributeNames(items).filter((attribute) => /token|cvv|cvc|card_?number/i.test(attribute)),
      ).toEqual([]);
    });
  });
}

/** Los nombres de todos los atributos de los ítems, también los anidados. */
function attributeNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(attributeNames);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]) => [name, ...attributeNames(inner)]);
}
