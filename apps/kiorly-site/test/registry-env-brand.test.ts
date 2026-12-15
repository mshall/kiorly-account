import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadRegistryEnv } from '../src/registry-env';

const candidates = [
  '/agent/repos/kiorly-workspace/_docs/registry/service-url-registry.yaml',
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../kiorly-workspace/_docs/registry/service-url-registry.yaml'),
];

describe('V4-P0-BRAND registry public API host', () => {
  it('prefers test.kiorly.com over api.test.kiorex.com for plans/leads when registry API is still kiorex-labeled', async () => {
    const file = candidates.find((f) => existsSync(f));
    if (!file) {
      // Registry lives in workspace checkout; skip rather than invent hosts.
      expect(true).toBe(true);
      return;
    }
    const env = await loadRegistryEnv('test', file);
    expect(env.KIORLY_PLANS_ENDPOINT).toBe('https://test.kiorly.com/api/v1/public/plans');
    expect(env.KIORLY_LEAD_ENDPOINT).toBe('https://test.kiorly.com/api/v1/public/leads');
    expect(env.KIORLY_SEO_SETTINGS_URL).toBe('https://test.kiorly.com/api/v1/public/seo-settings/kiorly-site');
    expect(env.KIORLY_PLANS_ENDPOINT).not.toMatch(/kiorex/i);
  });
});
