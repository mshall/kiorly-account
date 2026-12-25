// D-AM (W351): the design tokens served by Passport (dev-idp) and Kiorly Home come from the vendored @kiorly/ui-components release (dist/tokens.css), never from a hand edit.
// Both apps serve a plain CSS file (no bundler step for it), so each served file is a byte copy of the package file.
//   npx tsx scripts/sync-ui-tokens.ts           copy the package file to every served location
//   npx tsx scripts/sync-ui-tokens.ts --check   exit 1 when a served file differs (the same check runs in test/ui-tokens-package.test.ts)
// To upgrade: replace vendor/kiorly-ui-components-<v>.tgz (verify its sha256 against the release SHA256SUMS.txt), update the apps/passport-ui dependency and the lock file (npm install), run this script.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
// The pin has ONE source of truth: the file: dependency of apps/passport-ui (the lock file records its integrity). Never hard-code a version here.
export const PINNED_TARBALL = String(
  (JSON.parse(readFileSync(join(root, 'apps/passport-ui/package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies['@kiorly/ui-components'],
).replace(/^file:(\.\.\/)+/, '');
export const PACKAGE_FILE = 'package/dist/tokens.css';
export const SERVED = ['apps/dev-idp/assets/brand/tokens.css', 'apps/kiorly-home/public/brand/tokens.css'];

export function packagedTokens(): Buffer {
  return execFileSync('tar', ['-xzOf', join(root, PINNED_TARBALL), PACKAGE_FILE], { maxBuffer: 16 * 1024 * 1024 });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = packagedTokens();
  if (process.argv.includes('--check')) {
    const bad = SERVED.filter((f) => !readFileSync(join(root, f)).equals(want));
    if (bad.length) { console.error(`differs from ${PINNED_TARBALL}: ${bad.join(', ')}; run: npx tsx scripts/sync-ui-tokens.ts`); process.exit(1); }
    console.log('tokens.css copies match', PINNED_TARBALL);
  } else { for (const f of SERVED) writeFileSync(join(root, f), want); console.log('wrote', SERVED.join(', ')); }
}
