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
  it('exactly one ui-components tarball is vendored: the 0.10.0 release asset (sha256 from SHA256SUMS.txt)', () => {
    expect(readdirSync(join(root, 'vendor')).filter((f) => f.startsWith('kiorly-ui-components-'))).toEqual([PINNED_TARBALL.replace('vendor/', '')]);
    expect(createHash('sha256').update(readFileSync(join(root, PINNED_TARBALL))).digest('hex')).toBe('1bbfc782b9f1a76e8e4b404a94a103cecce0c8869926e8399e32297fc5c43629');
  });
});
