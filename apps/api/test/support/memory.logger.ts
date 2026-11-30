import type { LogContext, LogLevel, Logger } from '../../src/shared/application/ports/logger.port.js';

export interface LogEntry {
  readonly level: LogLevel;
  readonly message: string;
  readonly context?: LogContext;
}

/** Logger de pruebas: guarda cada llamada para que la prueba la inspeccione. */
export class MemoryLogger implements Logger {
  readonly entries: LogEntry[] = [];

  debug(message: string, context?: LogContext): void {
    this.record('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.record('info', message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.record('warn', message, context);
  }

  error(message: string, context?: LogContext): void {
    this.record('error', message, context);
  }

  /** Las entradas de un nivel. */
  at(level: LogLevel): LogEntry[] {
    return this.entries.filter((entry) => entry.level === level);
  }

  private record(level: LogLevel, message: string, context?: LogContext): void {
    this.entries.push(context === undefined ? { level, message } : { level, message, context });
  }
}
