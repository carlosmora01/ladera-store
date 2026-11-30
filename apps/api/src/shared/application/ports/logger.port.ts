// Puerto de registro: mensajes con contexto estructurado. El adaptador decide el formato y qué campos
// se ocultan; quien registra no manda datos personales a propósito.

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogContext = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}
