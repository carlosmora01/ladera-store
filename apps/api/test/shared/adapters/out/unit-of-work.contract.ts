import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it } from '@jest/globals';

import type { UnitOfWork, WriteBatch } from '../../../../src/shared/application/ports/unit-of-work.port.js';

/** Cada implementación aporta su unidad de trabajo, dos escrituras de ejemplo y cómo sembrar y leer. */
export interface UnitOfWorkFixture {
  readonly unitOfWork: UnitOfWork;
  putCounter(id: string, value: number): Promise<void>;
  /** El valor del contador, o `null` si no existe. */
  readCounter(id: string): Promise<number | null>;
  putRecord(id: string, name: string): Promise<void>;
  /** El nombre del registro, o `null` si no existe. */
  readRecord(id: string): Promise<string | null>;
  /** Prepara «restar `amount` del contador si alcanza». El ítem actual lleva el contador en `value`. */
  stageTake(batch: WriteBatch, counterId: string, amount: number, tag: string): void;
  /** Prepara «crear el registro si no existe». El ítem actual lleva el nombre en `name`. */
  stageCreate(batch: WriteBatch, recordId: string, name: string, tag: string): void;
  /** Corre `work` bajo la contención que la implementación sabe provocar, si alguna. */
  underContention<T>(work: () => Promise<T>): Promise<T>;
}

// Ids propios por prueba: las pruebas comparten tabla.
const uniqueId = (prefix: string): string => `${prefix}-${randomUUID()}`;

/** La misma batería contra cada implementación de `UnitOfWork`. */
export function describeUnitOfWorkContract(name: string, factory: () => UnitOfWorkFixture): void {
  describe(`${name} (unit of work contract)`, () => {
    let fixture: UnitOfWorkFixture;

    beforeEach(() => {
      fixture = factory();
    });

    it('applies every staged write when all conditions hold', async () => {
      const counter = uniqueId('counter');
      const record = uniqueId('record');
      await fixture.putCounter(counter, 5);

      const batch = fixture.unitOfWork.begin();
      fixture.stageTake(batch, counter, 2, 'stock');
      fixture.stageCreate(batch, record, 'first', 'record');

      expect(await batch.commit()).toEqual({ ok: true, value: undefined });
      expect(await fixture.readCounter(counter)).toBe(3);
      expect(await fixture.readRecord(record)).toBe('first');
    });

    it('applies nothing when one condition fails and reports its tag and current item', async () => {
      const counter = uniqueId('counter');
      const record = uniqueId('record');
      await fixture.putCounter(counter, 5);
      await fixture.putRecord(record, 'existing');

      const batch = fixture.unitOfWork.begin();
      fixture.stageTake(batch, counter, 2, 'stock');
      fixture.stageCreate(batch, record, 'second', 'record');

      expect(await batch.commit()).toEqual({
        ok: false,
        error: { conflicts: [{ tag: 'record', current: expect.objectContaining({ name: 'existing' }) }] },
      });
      expect(await fixture.readCounter(counter)).toBe(5);
      expect(await fixture.readRecord(record)).toBe('existing');
    });

    it('reports every failing tag', async () => {
      const empty = uniqueId('counter');
      const missing = uniqueId('counter');
      const record = uniqueId('record');
      const enough = uniqueId('counter');
      await fixture.putCounter(empty, 0);
      await fixture.putRecord(record, 'existing');
      await fixture.putCounter(enough, 5);

      const batch = fixture.unitOfWork.begin();
      fixture.stageTake(batch, empty, 1, 'empty');
      fixture.stageTake(batch, missing, 1, 'missing');
      fixture.stageCreate(batch, record, 'second', 'record');
      fixture.stageTake(batch, enough, 1, 'enough');

      expect(await batch.commit()).toEqual({
        ok: false,
        error: {
          conflicts: [
            { tag: 'empty', current: expect.objectContaining({ value: 0 }) },
            { tag: 'missing', current: null },
            { tag: 'record', current: expect.objectContaining({ name: 'existing' }) },
          ],
        },
      });
      expect(await fixture.readCounter(enough)).toBe(5);
      expect(await fixture.readCounter(missing)).toBeNull();
    });

    it('of 10 parallel commits that each take the last unit, exactly one succeeds and the counter ends at 0', async () => {
      const counter = uniqueId('counter');
      await fixture.putCounter(counter, 1);
      // Cada lote aparta la última unidad y crea su propio registro.
      const orders = Array.from({ length: 10 }, () => uniqueId('order'));
      const batches = orders.map((order) => {
        const batch = fixture.unitOfWork.begin();
        fixture.stageTake(batch, counter, 1, 'stock');
        fixture.stageCreate(batch, order, 'placed', 'order');
        return batch;
      });

      const results = await fixture.underContention(() =>
        Promise.all(batches.map((batch) => batch.commit())),
      );

      const winner = results.findIndex((result) => result.ok);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      const losers = results.filter((result) => !result.ok);
      expect(losers).toHaveLength(9);
      for (const loser of losers) {
        expect(loser).toEqual({
          ok: false,
          error: { conflicts: [{ tag: 'stock', current: expect.objectContaining({ value: 0 }) }] },
        });
      }
      expect(await fixture.readCounter(counter)).toBe(0);
      const placed = await Promise.all(orders.map((order) => fixture.readRecord(order)));
      expect(placed.filter((name) => name !== null)).toHaveLength(1);
      expect(placed[winner]).toBe('placed');
    });

    it('commits an empty batch as a success', async () => {
      expect(await fixture.unitOfWork.begin().commit()).toEqual({ ok: true, value: undefined });
    });

    it('refuses to commit a batch twice', async () => {
      const counter = uniqueId('counter');
      await fixture.putCounter(counter, 5);
      const batch = fixture.unitOfWork.begin();
      fixture.stageTake(batch, counter, 1, 'stock');
      await batch.commit();

      await expect(batch.commit()).rejects.toThrow('already committed');
      expect(await fixture.readCounter(counter)).toBe(4);
    });
  });
}
