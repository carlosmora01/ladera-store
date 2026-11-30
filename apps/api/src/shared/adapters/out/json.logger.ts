import type { LogContext, LogLevel, Logger } from '../../application/ports/logger.port.js';
import { sanitize } from './log-context.sanitizer.js';
import { writeToStdout } from './stdout.sink.js';

/** Una línea JSON por llamada, a la salida estándar (CloudWatch en Lambda, la terminal en local). */
export class JsonLogger implements Logger {
  constructor(private readonly write: (line: string) => void = writeToStdout) {}

  debug(message: string, context?: LogContext): void {
    this.log('debug', message, context);
  }

  info(message: string, context?: LogContext): void {
    this.log('info', message, context);
  }

  warn(message: string, context?: LogContext): void {
    this.log('warn', message, context);
  }

  error(message: string, context?: LogContext): void {
    this.log('error', message, context);
  }

  private log(level: LogLevel, message: string, context?: LogContext): void {
    const fixed = { timestamp: new Date().toISOString(), level, message };
    const safeContext = context === undefined ? {} : (sanitize(context, []) as Record<string, unknown>);
    // Los campos fijos salen primero y se repiten al final: una clave del contexto no los pisa.
    this.write(JSON.stringify({ ...fixed, ...safeContext, ...fixed }));
  }
}
