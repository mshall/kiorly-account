import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');
describe('visual guides (offline, from the committed label lock)', () => {
  it('validates all guides, 4 locales, 9 parts, gapless steps, privacy scan, generated files current', () => {
    const out = execFileSync('node', [path.join(root, 'tools/guides/check.mjs')], { encoding: 'utf8' });
    expect(out).toContain('ok:');
  });
});
