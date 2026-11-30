import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from '@jest/globals';

import { SPA_REWRITE_FUNCTION_PATH } from '../../src/edge/spa-rewrite.js';

interface CloudFrontRequest {
  method: string;
  uri: string;
  querystring: Record<string, { value: string }>;
  headers: Record<string, { value: string }>;
  cookies: Record<string, { value: string }>;
}
type Handler = (event: { request: CloudFrontRequest }) => CloudFrontRequest;

const source = readFileSync(SPA_REWRITE_FUNCTION_PATH, 'utf8');
// Se evalúa el archivo tal cual: sin módulos, como lo ejecuta CloudFront.
const handler = runInNewContext(`${source}\n;handler`, {}) as Handler;

function requestFor(uri: string): CloudFrontRequest {
  return { method: 'GET', uri, querystring: {}, headers: {}, cookies: {} };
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
