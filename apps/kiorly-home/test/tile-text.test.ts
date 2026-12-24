import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const css = readFileSync(join(dir, 'styles.css'), 'utf8');
const app = readFileSync(join(dir, 'App.tsx'), 'utf8');

// W235 F39: product tile text was cut to one line at tablet/desktop widths and the name could not wrap in fr/es.
describe('product tile text is never cut to one line', () => {
  it('keeps the two-line description clamp at every width (no one-line override in the two-column layout)', () => {
    expect(css).toMatch(/\.tile \.tdesc\{[^}]*-webkit-line-clamp:2/);
    expect(css).not.toMatch(/\.tile \.tdesc\{-webkit-line-clamp:1/);
    expect(css).not.toMatch(/line-clamp:1/);
  });
  it('lets the product name wrap to two lines instead of a single ellipsis line', () => {
    const rule = css.match(/\.tile \.tname\{[^}]+\}/)![0];
    expect(rule).not.toContain('white-space:nowrap');
    expect(rule).toContain('line-clamp:2');
  });
  it('exposes the full name and description as a title when clamped', () => {
    expect(app).toContain('className="tname" title={t.tile[k]}');
    expect(app).toContain('className="tdesc" title={t.hl[k]}');
  });
});
