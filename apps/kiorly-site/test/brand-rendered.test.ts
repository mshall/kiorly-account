// V5 section 03 brand: no Kiorex / كيوريكس in anything the built site ships (HTML, JS, CSS, JSON, SVG, sitemap).
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
const tmp: string[] = [];
afterAll(() => { for (const t of tmp) rmSync(t, { recursive: true, force: true }); });

describe('rendered brand', () => {
  it('the built site contains no Kiorex / كيوريكس in any text file', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-brand-')); tmp.push(out);
    await buildSite(resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example', KIORLY_PLANS_ENDPOINT: 'https://api.example/api/v1/public/plans' }), out);
    const hits: string[] = [];
    for (const f of walk(out)) {
      if (!/\.(html|js|css|json|svg|xml|txt|webmanifest)$/.test(f)) continue;
      const t = readFileSync(f, 'utf8'); // the one staged compatibility alias (removed when the platform serves kiorly.provider_applicant_portal)
      const m = t.replace(/kiorex\.provider_applicant_portal/g, '').match(/.{0,40}(kiorex|كيوريكس).{0,40}/gi);
      if (m) hits.push(`${path.relative(out, f)}: ${m.slice(0, 3).join(' | ')}`);
    }
    expect(hits).toEqual([]);
  });
});
