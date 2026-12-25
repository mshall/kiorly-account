// D-AM (W351): the served design tokens are the pinned @kiorly/ui-components release byte for byte, and the vendored tarball is the release asset.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PINNED_TARBALL, SERVED, packagedTokens } from '../scripts/sync-ui-tokens.ts';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

describe('design tokens come from @kiorly/ui-components', () => {
  it.each(SERVED)('%s equals dist/tokens.css of the pinned tarball', (f) => {
    expect(readFileSync(join(root, f)).equals(packagedTokens()), 'run: npx tsx scripts/sync-ui-tokens.ts').toBe(true);
  });
  it('exactly one ui-components tarball is vendored, it is the one the app depends on, and it matches the lock file integrity', () => {
    expect(PINNED_TARBALL).toMatch(/^vendor\/kiorly-ui-components-\d+\.\d+\.\d+\.tgz$/);
    expect(readdirSync(join(root, 'vendor')).filter((f) => f.startsWith('kiorly-ui-components-'))).toEqual([PINNED_TARBALL.replace('vendor/', '')]);
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, { resolved?: string; integrity?: string }> };
    const entry = lock.packages['node_modules/@kiorly/ui-components'];
    expect(entry.resolved).toBe(`file:${PINNED_TARBALL}`);
    expect(`sha512-${createHash('sha512').update(readFileSync(join(root, PINNED_TARBALL))).digest('base64')}`).toBe(entry.integrity);
  });
});
