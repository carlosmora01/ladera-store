import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { JsonLogger } from '../../../../src/shared/adapters/out/json.logger.js';
import type { LogLevel } from '../../../../src/shared/application/ports/logger.port.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function capture(): { logger: JsonLogger; lines: string[] } {
  const lines: string[] = [];
  return { logger: new JsonLogger((line) => lines.push(line)), lines };
}

function parse(line: string | undefined): Record<string, unknown> {
  return JSON.parse(line ?? 'null') as Record<string, unknown>;
}

describe('JsonLogger', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each<LogLevel>(['debug', 'info', 'warn', 'error'])(
    'writes one JSON line per %s call with level, message, timestamp and context',
    (level) => {
      const { logger, lines } = capture();

      logger[level]('order placed', { requestId: 'req-1', total: 4200 });

      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain('\n');
      expect(parse(lines[0])).toEqual({
        level,
        message: 'order placed',
        timestamp: expect.stringMatching(ISO_DATE),
        requestId: 'req-1',
        total: 4200,
      });
    },
  );

  it('writes a line without context', () => {
    const { logger, lines } = capture();

    logger.info('server started');

    expect(parse(lines[0])).toEqual({
      level: 'info',
      message: 'server started',
      timestamp: expect.stringMatching(ISO_DATE),
    });
  });

  it('redacts personal and secret fields', () => {
    const { logger, lines } = capture();

    logger.info('customer data', {
      email: 'ana@example.test',
      fullName: 'Ana Prueba',
      phone: '3001234567',
      address: { line1: 'Calle 1 # 2-3', city: 'Bogota' },
      cardToken: 'tok_fake_card_for_tests',
      privateKey: 'private-key-for-tests',
      authorization: 'Bearer token-for-tests',
      status: 'PENDING',
    });

    expect(parse(lines[0])).toMatchObject({
      email: '[redacted]',
      fullName: '[redacted]',
      phone: '[redacted]',
      address: '[redacted]',
      cardToken: '[redacted]',
      privateKey: '[redacted]',
      authorization: '[redacted]',
      status: 'PENDING',
    });
  });

  it('redacts nested fields, inside objects and arrays, whatever the key case', () => {
    const { logger, lines } = capture();

    logger.warn('nested', {
      request: { headers: { Authorization: 'Bearer token-for-tests', accept: 'application/json' } },
      customers: [{ id: 'c-1', Email: 'ana@example.test', contact: { PHONE: '3001234567' } }],
    });

    expect(parse(lines[0])).toMatchObject({
      request: { headers: { Authorization: '[redacted]', accept: 'application/json' } },
      customers: [{ id: 'c-1', Email: '[redacted]', contact: { PHONE: '[redacted]' } }],
    });
    expect(lines[0]).not.toContain('ana@example.test');
    expect(lines[0]).not.toContain('token-for-tests');
    expect(lines[0]).not.toContain('3001234567');
  });

  it('also redacts the secrets of the payment gateway and the origin check', () => {
    const { logger, lines } = capture();

    logger.info('config', {
      integritySecret: 'integrity-secret-for-tests',
      eventsSecret: 'events-secret-for-tests',
      secret: 'origin-secret-for-tests',
      password: 'password-for-tests',
      token: 'token-for-tests',
      cookie: 'session=for-tests',
    });

    const line = lines[0] ?? '';
    expect(line).not.toContain('for-tests');
    expect(line.split('[redacted]')).toHaveLength(7);
  });

  const SENSITIVE_VARIANTS: [string, string[]][] = [
    [
      'snake_case',
      [
        'customer_email',
        'full_name',
        'phone_number',
        'card_token',
        'private_key',
        'acceptance_token',
        'accept_personal_auth',
        'client_secret',
        'user_password',
        'ip_address',
      ],
    ],
    [
      'kebab-case',
      ['customer-email', 'x-api-key', 'set-cookie', 'x-auth-token', 'proxy-authorization', 'x-full-name'],
    ],
    [
      'camelCase',
      [
        'customerEmail',
        'phoneNumber',
        'cardToken',
        'accessToken',
        'apiKey',
        'acceptanceToken',
        'personalAuthToken',
        'acceptPersonalAuth',
        'clientSecret',
        'ipAddress',
      ],
    ],
    ['PascalCase and upper case', ['FullName', 'PrivateKey', 'API_KEY', 'SET-COOKIE', 'ACCEPTANCE_TOKEN']],
  ];

  it.each(SENSITIVE_VARIANTS)('redacts %s key variants at any depth', (_style, keys) => {
    const { logger, lines } = capture();
    const flat = Object.fromEntries(keys.map((key) => [key, 'value-for-tests']));

    logger.info('variants', { ...flat, nested: { deeper: { ...flat } }, list: [{ ...flat }, [{ ...flat }]] });

    const line = lines[0] ?? '';
    expect(line).not.toContain('value-for-tests');
    expect(line.split('[redacted]')).toHaveLength(keys.length * 4 + 1);
  });

  it('redacts a sensitive key whatever the type of its value', () => {
    const { logger, lines } = capture();

    logger.info('shapes', {
      customer_email: ['a@example.test'],
      card_token: { raw: 'x' },
      phone_number: 3001234567,
    });

    expect(parse(lines[0])).toMatchObject({
      customer_email: '[redacted]',
      card_token: '[redacted]',
      phone_number: '[redacted]',
    });
  });

  it('keeps keys that only look similar to a sensitive one', () => {
    const { logger, lines } = capture();

    logger.info('harmless', {
      requestId: 'req-3',
      statusCode: 200,
      route: '/api/v1/orders',
      durationMs: 4.2,
      tokenCount: 3,
      emailVerified: true,
      secretsLoaded: 2,
      addressType: 'home',
      keyCount: 1,
    });

    expect(parse(lines[0])).toMatchObject({
      requestId: 'req-3',
      statusCode: 200,
      route: '/api/v1/orders',
      durationMs: 4.2,
      tokenCount: 3,
      emailVerified: true,
      secretsLoaded: 2,
      addressType: 'home',
      keyCount: 1,
    });
  });

  it('serializes errors with name, message and stack', () => {
    const { logger, lines } = capture();

    logger.error('failed', { error: new RangeError('out of range') });

    const logged = parse(lines[0]) as { error: { name: string; message: string; stack: string } };
    expect(logged.error.name).toBe('RangeError');
    expect(logged.error.message).toBe('out of range');
    expect(logged.error.stack).toContain('RangeError: out of range');
  });

  it('writes bigint values as text and cuts circular references instead of throwing', () => {
    const { logger, lines } = capture();
    const circular: Record<string, unknown> = { name: 'loop' };
    circular.self = circular;

    logger.info('odd values', { amount: 12n, circular, shared: [{ a: 1 }] });

    expect(parse(lines[0])).toMatchObject({
      amount: '12',
      circular: { name: 'loop', self: '[circular]' },
      shared: [{ a: 1 }],
    });
  });

  it('writes dates as ISO text', () => {
    const { logger, lines } = capture();

    logger.info('dated', { placedAt: new Date('2026-01-15T12:00:00.000Z') });

    expect(parse(lines[0])).toMatchObject({ placedAt: '2026-01-15T12:00:00.000Z' });
  });

  it('keeps the same object logged twice when it is not a cycle', () => {
    const { logger, lines } = capture();
    const shared = { a: 1 };

    logger.info('twice', { first: shared, second: shared });

    expect(parse(lines[0])).toMatchObject({ first: { a: 1 }, second: { a: 1 } });
  });

  it('keeps a key named __proto__ as plain data', () => {
    const { logger, lines } = capture();
    const context = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;

    logger.info('proto', context);

    expect(lines[0]).toContain('"__proto__":{"polluted":true}');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('never lets the context overwrite level, message or timestamp', () => {
    const { logger, lines } = capture();

    logger.info('real message', { level: 'fake', message: 'fake', timestamp: 'fake', kept: true });

    expect(parse(lines[0])).toEqual({
      level: 'info',
      message: 'real message',
      timestamp: expect.stringMatching(ISO_DATE),
      kept: true,
    });
  });

  it('writes to standard output, one line each, when no writer is given', () => {
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    // En Lambda `console.log` antepone texto y CloudWatch deja de leer el JSON: nunca debe usarse.
    const consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    new JsonLogger().info('to stdout', { requestId: 'req-2' });

    expect(consoleLog).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
    const written = String(write.mock.calls[0]?.[0]);
    expect(written.endsWith('\n')).toBe(true);
    expect(parse(written.trimEnd())).toMatchObject({ message: 'to stdout', requestId: 'req-2' });
  });
});
