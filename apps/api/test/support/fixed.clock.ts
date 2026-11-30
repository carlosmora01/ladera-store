import type { Clock } from '../../src/shared/application/ports/clock.port.js';

/** Reloj de pruebas: la hora solo cambia cuando la prueba lo pide. */
export class FixedClock implements Clock {
  private current: Date;

  constructor(initial: Date = new Date('2026-01-15T12:00:00.000Z')) {
    this.current = new Date(initial);
  }

  now(): Date {
    // Una copia: quien llama no puede mover la hora del reloj mutando el Date.
    return new Date(this.current);
  }

  set(date: Date): void {
    this.current = new Date(date);
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}
