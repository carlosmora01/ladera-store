import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from '@jest/globals';

import { SPA_REWRITE_FUNCTION_PATH } from '../../src/edge/spa-rewrite.js';

interface QueryValue {
  value: string;
  multiValue?: { value: string }[];
}
interface CloudFrontRequest {
  method: string;
  uri: string;
  querystring: Record<string, QueryValue>;
  headers: Record<string, { value: string }>;
  cookies: Record<string, { value: string }>;
}
interface CloudFrontResponse {
  statusCode: number;
  statusDescription: string;
  headers: Record<string, { value: string }>;
}
type Handler = (event: { request: CloudFrontRequest }) => CloudFrontRequest;

const source = readFileSync(SPA_REWRITE_FUNCTION_PATH, 'utf8');
// Se evalúa el archivo tal cual: sin módulos, como lo ejecuta CloudFront.
const handler = runInNewContext(`${source}\n;handler`, {}) as Handler;

// La misma función devuelve la petición reescrita o, con `www.`, una respuesta.
const respond = handler as unknown as (event: { request: CloudFrontRequest }) => CloudFrontResponse;

function requestFor(
  uri: string,
  host?: string,
  querystring: Record<string, QueryValue> = {},
): CloudFrontRequest {
  const headers: Record<string, { value: string }> = host === undefined ? {} : { host: { value: host } };
  return { method: 'GET', uri, querystring, headers, cookies: {} };
}

describe('spa-rewrite.function.js', () => {
  it.each(['/', '/cafes/geisha-narino', '/pedido/LAD-7K2Q9DXM4P', '/cafes/'])(
    'rewrites the deep link %s to /index.html',
    (uri) => {
      expect(handler({ request: requestFor(uri) }).uri).toBe('/index.html');
    },
  );

  it.each([
    '/assets/index-4f3a.js',
    '/openapi.json',
    '/favicon.svg',
    '/index.html',
    '/products/geisha-narino.webp',
  ])('leaves the file %s unchanged', (uri) => {
    expect(handler({ request: requestFor(uri) }).uri).toBe(uri);
  });

  it('only looks at the last segment for the dot', () => {
    expect(handler({ request: requestFor('/v1.2/cafes') }).uri).toBe('/index.html');
    expect(handler({ request: requestFor('/v1.2/cafes/') }).uri).toBe('/index.html');
  });

  it('keeps querystring and headers untouched', () => {
    const request: CloudFrontRequest = {
      ...requestFor('/cafes/geisha-narino'),
      querystring: { origen: { value: 'newsletter' } },
      headers: { host: { value: 'tienda.example' }, accept: { value: 'text/html' } },
      cookies: { sesion: { value: 'abc' } },
    };

    const result = handler({ request });

    expect(result.uri).toBe('/index.html');
    expect(result.method).toBe('GET');
    expect(result.querystring).toEqual({ origen: { value: 'newsletter' } });
    expect(result.headers).toEqual({ host: { value: 'tienda.example' }, accept: { value: 'text/html' } });
    expect(result.cookies).toEqual({ sesion: { value: 'abc' } });
  });

  it('redirects www to the apex keeping path and query', () => {
    const moved = (location: string) => ({
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: location } },
    });

    expect(respond({ request: requestFor('/', 'www.example.com') })).toEqual(moved('https://example.com/'));
    expect(respond({ request: requestFor('/cafes/geisha-narino', 'www.example.com') })).toEqual(
      moved('https://example.com/cafes/geisha-narino'),
    );
    expect(
      respond({
        request: requestFor('/cafes', 'www.example.com', {
          origen: { value: 'newsletter' },
          page: { value: '2' },
        }),
      }),
    ).toEqual(moved('https://example.com/cafes?origen=newsletter&page=2'));
    expect(
      respond({
        request: requestFor('/cafes', 'www.example.com', {
          tag: { value: 'a', multiValue: [{ value: 'a' }, { value: 'b' }] },
          page: { value: '2' },
        }),
      }),
    ).toEqual(moved('https://example.com/cafes?tag=a&tag=b&page=2'));
  });

  it('leaves non-www hosts to the rewrite', () => {
    for (const host of ['example.com', 'api.example.com', 'wwwexample.com', 'awww.example.com']) {
      expect(handler({ request: requestFor('/cafes/geisha-narino', host) }).uri).toBe('/index.html');
      expect(handler({ request: requestFor('/assets/index-4f3a.js', host) }).uri).toBe(
        '/assets/index-4f3a.js',
      );
    }
  });

  it('redirects only for a plain lowercase www host', () => {
    const hosts = [
      'www.example.com@evil.com',
      'WWW.EXAMPLE.COM',
      'www.example.com:8080',
      'www.example',
      'www.',
      'www..example.com',
      'www.exa mple.com',
      'www.example.com/evil',
    ];

    for (const host of hosts) {
      expect(handler({ request: requestFor('/cafes/geisha-narino', host) }).uri).toBe('/index.html');
    }
  });

  it('is plain cloudfront-js-2.0 without import, export or require', () => {
    const code = source
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('//'))
      .join('\n');

    expect(code).not.toMatch(/\bimport\b/);
    expect(code).not.toMatch(/\bexport\b/);
    expect(code).not.toMatch(/\brequire\b/);
    expect(typeof handler).toBe('function');
  });

  it('silences no-unused-vars for the handler that CloudFront calls by name', () => {
    expect(source).toMatch(/\/\/ eslint-disable-next-line no-unused-vars\r?\nfunction handler\(event\)/);
  });
});

describe('SPA_REWRITE_FUNCTION_PATH', () => {
  it('is the absolute path of spa-rewrite.function.js', () => {
    expect(isAbsolute(SPA_REWRITE_FUNCTION_PATH)).toBe(true);
    expect(SPA_REWRITE_FUNCTION_PATH.endsWith('spa-rewrite.function.js')).toBe(true);
  });
});
