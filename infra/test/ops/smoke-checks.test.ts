import { afterEach, describe, expect, it } from '@jest/globals';

import { formatSmokeResult, runSmokeChecks } from '../../src/ops/smoke-checks.js';
import type { SmokeResult } from '../../src/ops/smoke-checks.js';
import { BODY_MARKER, HEADER_MARKER, HEALTHY_SITE, startFakeDeployment } from './fake-deployment.js';
import type { FakeDeployment, Routes } from './fake-deployment.js';

const CHECK_NAMES = [
  'api health through CloudFront',
  'API 404 is not the SPA',
  'deep link serves the SPA',
  'home carries the security headers',
  'missing asset is not rewritten',
  'OpenAPI document is published',
  'API refuses calls that skip CloudFront',
];

const started: FakeDeployment[] = [];

async function smoke(overrides: { site?: Routes; api?: Routes } = {}, timeoutMs?: number) {
  const deployment = await startFakeDeployment(overrides);
  started.push(deployment);
  const input = { siteUrl: deployment.siteUrl, apiEndpoint: deployment.apiEndpoint };
  return runSmokeChecks(timeoutMs === undefined ? input : { ...input, timeoutMs });
}

function resultNamed(results: readonly SmokeResult[], name: string): SmokeResult {
  const found = results.find((result) => result.name === name);
  if (found === undefined) throw new Error(`no result named ${name}`);
  return found;
}

function failedNames(results: readonly SmokeResult[]): string[] {
  return results.filter((result) => !result.ok).map((result) => result.name);
}

afterEach(async () => {
  await Promise.all(started.splice(0).map((deployment) => deployment.close()));
});

describe('runSmokeChecks', () => {
  it('all checks pass against a healthy deployment', async () => {
    const results = await smoke();

    expect(results.map((result) => result.name)).toEqual(CHECK_NAMES);
    expect(failedNames(results)).toEqual([]);
    expect(resultNamed(results, 'deep link serves the SPA').detail).toBe('HTTP 200 text/html');
  });

  it('fails when an API 404 comes back as the SPA', async () => {
    const results = await smoke({
      site: { '/api/v1/smoke-unknown-route': { status: 200, type: 'text/html', body: '<html></html>' } },
    });

    expect(failedNames(results)).toEqual(['API 404 is not the SPA']);
    expect(resultNamed(results, 'API 404 is not the SPA').detail).toBe(
      'HTTP 200 text/html; missing: status 404, JSON content type',
    );
  });

  it('fails when a deep link answers 403', async () => {
    const results = await smoke({
      site: { '/cafes/smoke-deep-link': { status: 403, type: 'application/xml', body: '<Error/>' } },
    });

    expect(failedNames(results)).toEqual(['deep link serves the SPA']);
    expect(resultNamed(results, 'deep link serves the SPA').detail).toBe(
      'HTTP 403 application/xml; missing: status 200, HTML content type',
    );
  });

  it('fails when HSTS or the CSP is missing', async () => {
    const home = HEALTHY_SITE['/'];
    if (home === undefined) throw new Error('the healthy site has no home');
    const headersWithout = (...removed: string[]) =>
      Object.fromEntries(Object.entries(home.headers ?? {}).filter(([name]) => !removed.includes(name)));

    const withoutHsts = await smoke({
      site: { '/': { ...home, headers: headersWithout('strict-transport-security') } },
    });
    const withoutCsp = await smoke({
      site: { '/': { ...home, headers: headersWithout('content-security-policy') } },
    });
    const withoutConnectSrc = await smoke({
      site: {
        '/': {
          ...home,
          headers: {
            ...headersWithout('content-security-policy'),
            'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
          },
        },
      },
    });

    expect(resultNamed(withoutHsts, 'home carries the security headers').detail).toBe(
      'HTTP 200 text/html; missing: Strict-Transport-Security',
    );
    expect(resultNamed(withoutCsp, 'home carries the security headers').detail).toBe(
      "HTTP 200 text/html; missing: CSP frame-ancestors 'none', CSP connect-src",
    );
    expect(resultNamed(withoutConnectSrc, 'home carries the security headers').detail).toBe(
      'HTTP 200 text/html; missing: CSP connect-src',
    );
    for (const results of [withoutHsts, withoutCsp, withoutConnectSrc]) {
      expect(failedNames(results)).toEqual(['home carries the security headers']);
    }
  });

  it('fails when the API answers a direct call', async () => {
    const results = await smoke({
      api: { '/api/v1/health': { status: 200, type: 'application/json', body: '{"status":"ok"}' } },
    });

    expect(failedNames(results)).toEqual(['API refuses calls that skip CloudFront']);
    expect(resultNamed(results, 'API refuses calls that skip CloudFront').detail).toBe(
      'HTTP 200 application/json; missing: status 403',
    );
  });

  it('fails when a missing asset is rewritten to index.html', async () => {
    const results = await smoke({
      site: { '/assets/smoke-missing.js': { status: 200, type: 'text/html', body: '<html></html>' } },
    });

    expect(failedNames(results)).toEqual(['missing asset is not rewritten']);
    expect(resultNamed(results, 'missing asset is not rewritten').detail).toBe(
      'HTTP 200 text/html; missing: status 403 or 404',
    );
  });

  it('fails when the health check lacks no-store or the OpenAPI has no openapi field', async () => {
    const results = await smoke({
      site: {
        '/api/v1/health': { status: 200, type: 'application/json', body: '{}' },
        '/openapi.json': { status: 200, type: 'application/json', body: '{"info":{}}' },
      },
    });

    expect(failedNames(results)).toEqual(['api health through CloudFront', 'OpenAPI document is published']);
    expect(resultNamed(results, 'api health through CloudFront').detail).toBe(
      'HTTP 200 application/json; missing: Cache-Control no-store',
    );
    expect(resultNamed(results, 'OpenAPI document is published').detail).toBe(
      'HTTP 200 application/json; missing: openapi field',
    );
  });

  it('treats an OpenAPI body that is not JSON as missing the openapi field', async () => {
    const results = await smoke({
      site: { '/openapi.json': { status: 200, type: 'application/json', body: 'not json' } },
    });

    expect(resultNamed(results, 'OpenAPI document is published').detail).toBe(
      'HTTP 200 application/json; missing: openapi field',
    );
  });

  it('never puts header values or bodies in the details', async () => {
    const healthy = await smoke();
    // Todo roto: los valores siguen sin salir.
    const broken = await smoke({
      site: Object.fromEntries(
        Object.keys(HEALTHY_SITE).map((path) => [
          path,
          {
            status: 500,
            type: 'text/html; charset=utf-8',
            headers: { 'x-marker': HEADER_MARKER },
            body: BODY_MARKER,
          },
        ]),
      ),
      api: { '/api/v1/health': { status: 500, type: 'text/plain', body: BODY_MARKER } },
    });

    expect(failedNames(broken)).toEqual(CHECK_NAMES);
    for (const result of [...healthy, ...broken]) {
      for (const secret of ['payment-gateway', 'max-age', "'self'", BODY_MARKER, HEADER_MARKER]) {
        expect(result.detail).not.toContain(secret);
      }
    }
  });

  it('reports only a media type, never the raw Content-Type value', async () => {
    const results = await smoke({
      site: { '/cafes/smoke-deep-link': { status: 200, type: `text/html; ${HEADER_MARKER}`, body: '' } },
    });
    const odd = await smoke({
      site: { '/cafes/smoke-deep-link': { status: 200, type: HEADER_MARKER, body: '' } },
    });

    expect(resultNamed(results, 'deep link serves the SPA').detail).toBe('HTTP 200 text/html');
    expect(resultNamed(odd, 'deep link serves the SPA').detail).toBe(
      'HTTP 200 unknown; missing: HTML content type',
    );
  });

  it('a timeout is a failed check, not a crash', async () => {
    const results = await smoke({ site: { '/cafes/smoke-deep-link': { status: 200, hang: true } } }, 300);

    expect(results.map((result) => result.name)).toEqual(CHECK_NAMES);
    expect(failedNames(results)).toEqual(['deep link serves the SPA']);
    expect(resultNamed(results, 'deep link serves the SPA').detail).toBe('timed out after 300 ms');
  });

  it('a refused connection is a failed check with a fixed message', async () => {
    const deployment = await startFakeDeployment();
    const { siteUrl, apiEndpoint } = deployment;
    await deployment.close();

    const results = await runSmokeChecks({ siteUrl, apiEndpoint, timeoutMs: 2_000 });

    expect(failedNames(results)).toEqual(CHECK_NAMES);
    expect(new Set(results.map((result) => result.detail))).toEqual(new Set(['network error']));
  });

  it('an invalid URL is a failed check, not a crash', async () => {
    const results = await runSmokeChecks({ siteUrl: 'not a url', apiEndpoint: 'also not a url' });

    expect(failedNames(results)).toEqual(CHECK_NAMES);
    expect(new Set(results.map((result) => result.detail))).toEqual(new Set(['invalid URL']));
  });

  it('accepts URLs with a trailing slash and a custom fetch', async () => {
    const deployment = await startFakeDeployment();
    started.push(deployment);
    const seen: string[] = [];
    const recording: typeof fetch = (input, init) => {
      seen.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      return fetch(input, init);
    };

    const results = await runSmokeChecks({
      siteUrl: `${deployment.siteUrl}/`,
      apiEndpoint: `${deployment.apiEndpoint}/`,
      fetchImpl: recording,
    });

    expect(failedNames(results)).toEqual([]);
    expect(seen).toHaveLength(7);
    expect(seen).toContain(`${deployment.siteUrl}/cafes/smoke-deep-link`);
    expect(seen).toContain(`${deployment.apiEndpoint}/api/v1/health`);
  });
});

describe('formatSmokeResult', () => {
  it('prints ok lines and FAIL lines with the detail', () => {
    expect(
      formatSmokeResult({ name: 'deep link serves the SPA', ok: true, detail: 'HTTP 200 text/html' }),
    ).toBe('ok   deep link serves the SPA');
    expect(formatSmokeResult({ name: 'deep link serves the SPA', ok: false, detail: 'network error' })).toBe(
      'FAIL deep link serves the SPA: network error',
    );
  });
});
