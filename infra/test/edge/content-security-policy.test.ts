import { describe, expect, it } from '@jest/globals';

import {
  API_CONTENT_SECURITY_POLICY,
  buildSiteContentSecurityPolicy,
} from '../../src/edge/content-security-policy.js';
import { TEST_GATEWAY_ORIGIN } from '../support/test-app.js';

// Política documentada, en una sola línea.
const DOCUMENTED_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${TEST_GATEWAY_ORIGIN}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

function directive(policy: string, name: string): string | undefined {
  return policy.split('; ').find((part) => part === name || part.startsWith(`${name} `));
}

describe('buildSiteContentSecurityPolicy', () => {
  it('matches the documented policy for the example origin', () => {
    expect(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN)).toBe(DOCUMENTED_POLICY);
  });

  it('allows the gateway origin only in connect-src', () => {
    const policy = buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN);

    expect(directive(policy, 'connect-src')).toBe(`connect-src 'self' ${TEST_GATEWAY_ORIGIN}`);
    expect(policy.split(TEST_GATEWAY_ORIGIN)).toHaveLength(2);
    expect(directive(policy, 'default-src')).toBe("default-src 'self'");
  });

  it('keeps scripts and styles to self, without unsafe-inline or unsafe-eval', () => {
    const policy = buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN);

    expect(directive(policy, 'script-src')).toBe("script-src 'self'");
    expect(directive(policy, 'style-src')).toBe("style-src 'self'");
    expect(policy).not.toContain('unsafe-inline');
    expect(policy).not.toContain('unsafe-eval');
  });

  it("forbids framing with frame-ancestors 'none'", () => {
    expect(directive(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN), 'frame-ancestors')).toBe(
      "frame-ancestors 'none'",
    );
    expect(API_CONTENT_SECURITY_POLICY).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it('accepts a lowercase https origin with a port', () => {
    expect(buildSiteContentSecurityPolicy('https://gateway.example:8443')).toContain(
      "connect-src 'self' https://gateway.example:8443;",
    );
  });

  it('rejects an origin that is http, has a path, a trailing slash or uppercase letters', () => {
    const rejected = [
      'http://api.payment-gateway.example',
      'https://api.payment-gateway.example/v1',
      'https://api.payment-gateway.example/',
      'https://API.payment-gateway.example',
      'https://api.payment-gateway.example\n',
      "https://api.payment-gateway.example; script-src 'unsafe-inline'",
      'https://api.payment-gateway.example?x=1',
      'https://',
      '',
    ];

    for (const origin of rejected) {
      expect(() => buildSiteContentSecurityPolicy(origin)).toThrow(TypeError);
    }
  });

  it('rejects a host with a semicolon, which would inject a CSP directive', () => {
    // WHATWG acepta ';' en el host: `.origin` lo devolvería tal cual.
    const origin = new URL('https://a;script-src.example/v1').origin;

    expect(origin).toContain(';');
    expect(() => buildSiteContentSecurityPolicy(origin)).toThrow(TypeError);
    expect(() => buildSiteContentSecurityPolicy('https://a;b.example')).toThrow(TypeError);
    expect(() => buildSiteContentSecurityPolicy('https://a b.example')).toThrow(TypeError);
  });

  it('never echoes the rejected origin in the error message', () => {
    const secretLooking = 'https://Gateway-Secret.example/path';
    let message = '';
    try {
      buildSiteContentSecurityPolicy(secretLooking);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).not.toBe('');
    expect(message.toLowerCase()).not.toContain('gateway-secret');
    expect(message).not.toContain('example');
    expect(message).not.toContain('/path');
  });

  it("stays under CloudFront's 1783-character limit", () => {
    const longestHost = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;

    expect(buildSiteContentSecurityPolicy(TEST_GATEWAY_ORIGIN).length).toBeLessThan(1783);
    expect(buildSiteContentSecurityPolicy(`https://${longestHost}:65535`).length).toBeLessThan(1783);
  });
});
