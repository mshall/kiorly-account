// DS-2 STEP 2 boundary check for kiorly-account: runs scripts/separation-boundary.mjs and its negative fixtures.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
// @ts-expect-error - plain .mjs script has no declaration file
import { scanText } from '../scripts/separation-boundary.mjs';

const ROOT = resolve(import.meta.dirname, '..');

describe('separation boundary check', () => {
  it('the repository passes the separation boundary check', () => {
    const out = execFileSync(process.execPath, [resolve(ROOT, 'scripts/separation-boundary.mjs')], { cwd: ROOT, encoding: 'utf8' });
    expect(out).toContain('separation-boundary: OK');
  });

  it('rejects cross-zone imports and escaping relative imports', () => {
    const a = scanText('apps/x/src/a.ts', "import { X } from '@kiorly/marketplace-api';");
    expect(a.join('\n')).toContain('imports another zone/repository package');
    const esc = '../'.repeat(4) + 'outside/thing';
    const b = scanText('apps/x/src/a.ts', `import x from '${esc}';`);
    expect(b.join('\n')).toContain('escapes the repository');
  });

  it('ignores tests and comments (existing fixtures stay legal)', () => {
    expect(scanText('apps/x/src/a.spec.ts', "import '@kiorly/marketplace-api';")).toEqual([]);
    expect(scanText('apps/x/src/a.ts', "// '@kiorly/marketplace-api' in a comment\nconst a = 1;")).toEqual([]);
  });
});
