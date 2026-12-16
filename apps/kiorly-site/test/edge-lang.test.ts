import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// The CloudFront Function of the business site: directory index plus ?lang=ar|en redirects to the path-prefix convention (link-preview crawlers run no script).
const ctx: { handler?: (e: unknown) => { uri?: string; statusCode?: number; headers?: Record<string, { value: string }> } } = {};
vm.runInNewContext(readFileSync(path.resolve(__dirname, '../deploy/cloudfront-index-rewrite.js'), 'utf8'), ctx);
const run = (uri: string, qs: Record<string, unknown> = {}) => ctx.handler!({ request: { uri, querystring: qs } });

describe('kiorly-site edge function', () => {
  it('keeps the directory index behaviour', () => {
    expect(run('/ar/').uri).toBe('/ar/index.html');
    expect(run('/ar/pricing').uri).toBe('/ar/pricing/index.html');
    expect(run('/favicon.svg').uri).toBe('/favicon.svg');
    expect(run('/').uri).toBe('/index.html');
  });
  it('redirects an unprefixed ?lang=ar|en link to the language page, keeping other parameters', () => {
    const a = run('/', { lang: { value: 'en' } });
    expect(a.statusCode).toBe(302); expect(a.headers!.location!.value).toBe('/en/');
    expect(run('/pricing', { lang: { value: 'ar' }, utm_source: { value: 'wa' } }).headers!.location!.value).toBe('/ar/pricing/?utm_source=wa');
    expect(run('/privacy/', { lang: { value: 'en' } }).headers!.location!.value).toBe('/en/privacy/');
  });
  it('ignores an unknown value, a prefixed path and files (default stays as today)', () => {
    expect(run('/', { lang: { value: 'fr' } }).uri).toBe('/index.html');
    expect(run('/ar/pricing/', { lang: { value: 'en' } }).uri).toBe('/ar/pricing/index.html');
    expect(run('/favicon.ico', { lang: { value: 'en' } }).uri).toBe('/favicon.ico');
  });
});
