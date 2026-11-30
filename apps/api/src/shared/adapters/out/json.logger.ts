import type { LogContext, LogLevel, Logger } from '../../application/ports/logger.port.js';

const REDACTED = '[redacted]';
const CIRCULAR = '[circular]';

// Campos que nunca se escriben: datos personales del cliente y secretos. Se comparan sin distinguir
// mayúsculas, así que `Authorization` y `authorization` caen igual; el valor se oculta sea cual sea su forma.
const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  'email',
  'fullname',
  'phone',
  'address',
  'cardtoken',
  'privatekey',
  'authorization',
  'integritysecret',
  'eventssecret',
  'secret',
  'password',
  'token',
  'cookie',
]);

function writeToStdout(line: string): void {
  process.stdout.write(`${line}\n`);
}

/** Copia del valor lista para `JSON.stringify`: oculta campos sensibles, y no se rompe con ciclos ni `bigint`. */
function sanitize(value: unknown, ancestors: readonly object[]): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack };
  if (typeof value !== 'object' || value === null) return value;
  // Solo cuenta como ciclo un objeto que se contiene a sí mismo; el mismo objeto en dos ramas es válido.
  if (ancestors.includes(value)) return CIRCULAR;
  if (value instanceof Date) return value;

  const path = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item: unknown) => sanitize(item, path));
  // `fromEntries` define propiedades propias: una clave `__proto__` no toca el prototipo.
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : sanitize(item, path),
    ]),
  );
}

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
