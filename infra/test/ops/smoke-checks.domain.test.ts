import { afterEach, describe, expect, it } from '@jest/globals';

import { runSmokeChecks } from '../../src/ops/smoke-checks.js';
import { TEST_DOMAIN } from '../support/test-app.js';
import { startFakeDeployment } from './fake-deployment.js';
import type { FakeDeployment } from './fake-deployment.js';
import { CHECK_NAMES, failedNames, resultNamed } from './smoke-results.js';

const PUBLIC_API_CHECK = 'public API answers on its own domain';
const WWW_CHECK = 'www redirects to the apex';
// El valor codificado muestra cómo entrega CloudFront la consulta a la función.
const REDIRECT_PATH = '/cafes/smoke-redirect?smoke=1&q=a%20b%26c';
const WWW_URL = `https://www.${TEST_DOMAIN}${REDIRECT_PATH}`;
const APEX_URL = `https://${TEST_DOMAIN}${REDIRECT_PATH}`;

const started: FakeDeployment[] = [];

// Un `fetch` que contesta por `www.` y deja pasar lo demás al servidor de prueba.
function fetchWithWww(reply: Response): { fetchImpl: typeof fetch; wwwRequests: string[] } {
  const wwwRequests: string[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(`https://www.${TEST_DOMAIN}/`)) return fetch(input, init);
    wwwRequests.push(url);
    return Promise.resolve(reply);
  };
  return { fetchImpl, wwwRequests };
}

async function deployment(): Promise<FakeDeployment> {
  const fake = await startFakeDeployment();
  started.push(fake);
  return fake;
}

afterEach(async () => {
  await Promise.all(started.splice(0).map((fake) => fake.close()));
});

describe('runSmokeChecks with a custom domain', () => {
  it('smoke checks the public API and the www redirect only when given', async () => {
    const fake = await deployment();
    const base = { siteUrl: fake.siteUrl, apiEndpoint: fake.apiEndpoint };
    const redirect = new Response(null, { status: 301, headers: { location: APEX_URL } });
    const { fetchImpl, wwwRequests } = fetchWithWww(redirect);
    const names = async (extra: object) =>
      (await runSmokeChecks({ ...base, fetchImpl, ...extra })).map((result) => result.name);

    expect(await names({})).toEqual(CHECK_NAMES);
    expect(await names({ publicApiUrl: fake.siteUrl })).toEqual([...CHECK_NAMES, PUBLIC_API_CHECK]);
    expect(await names({ domain: TEST_DOMAIN })).toEqual([...CHECK_NAMES, WWW_CHECK]);
    expect(wwwRequests).toEqual([WWW_URL]);

    const full = await runSmokeChecks({
      ...base,
      fetchImpl,
      publicApiUrl: fake.siteUrl,
      domain: TEST_DOMAIN,
    });

    expect(full.map((result) => result.name)).toEqual([...CHECK_NAMES, PUBLIC_API_CHECK, WWW_CHECK]);
    expect(failedNames(full)).toEqual([]);
    expect(resultNamed(full, WWW_CHECK).detail).toBe('HTTP 301 unknown');
  });

  it('fails when the public API is unhealthy or www does not redirect to the apex', async () => {
    const fake = await deployment();
    const input = {
      siteUrl: fake.siteUrl,
      apiEndpoint: fake.apiEndpoint,
      domain: TEST_DOMAIN,
      // La URL pública del API apunta al servidor que rechaza las llamadas directas.
      publicApiUrl: fake.apiEndpoint,
    };
    const replies = {
      wrongPlace: new Response(null, { status: 301, headers: { location: 'https://elsewhere.example/' } }),
      // El valor decodificado: así se vería si CloudFront entregara la consulta sin codificar.
      decoded: new Response(null, {
        status: 301,
        headers: { location: `https://${TEST_DOMAIN}/cafes/smoke-redirect?smoke=1&q=a b&c` },
      }),
      notRedirected: new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    };

    const misplaced = await runSmokeChecks({
      ...input,
      fetchImpl: fetchWithWww(replies.wrongPlace).fetchImpl,
    });
    const decoded = await runSmokeChecks({ ...input, fetchImpl: fetchWithWww(replies.decoded).fetchImpl });
    const plain = await runSmokeChecks({
      ...input,
      fetchImpl: fetchWithWww(replies.notRedirected).fetchImpl,
    });

    expect(failedNames(misplaced)).toEqual([PUBLIC_API_CHECK, WWW_CHECK]);
    expect(resultNamed(misplaced, PUBLIC_API_CHECK).detail).toBe(
      'HTTP 403 application/json; missing: status 200, Cache-Control no-store',
    );
    expect(resultNamed(misplaced, WWW_CHECK).detail).toBe(
      'HTTP 301 unknown; missing: redirect to the apex with path and query',
    );
    expect(resultNamed(decoded, WWW_CHECK).detail).toBe(
      'HTTP 301 unknown; missing: redirect to the apex with path and query',
    );
    expect(resultNamed(plain, WWW_CHECK).detail).toBe(
      'HTTP 200 text/html; missing: status 301, redirect to the apex with path and query',
    );
    for (const result of [...misplaced, ...decoded, ...plain])
      expect(result.detail).not.toContain(TEST_DOMAIN);
  });
});
