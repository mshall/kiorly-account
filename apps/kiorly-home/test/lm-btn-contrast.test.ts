import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/styles.css'), 'utf8');

describe('Home language button dark contrast', () => {
  it('applies the dark fill in the same rule as the light text, after the light surface rule', () => {
    const light = css.indexOf('.lm-btn{');
    const dark = css.indexOf('[data-theme=dark] .lm-btn{');
    expect(light).toBeGreaterThan(-1);
    expect(dark).toBeGreaterThan(light);
    expect(css.slice(dark, dark + 120)).toContain('background:#2A2A2A');
    expect(css.slice(dark, dark + 120)).toContain('color:#F4F4F5');
  });

  it('does not transition .lm-btn background-color, so dark text never sits on a still-white fill', () => {
    const rule = css.match(/\.lm-btn\{[^}]+\}/);
    expect(rule?.[0]).toBeTruthy();
    expect(rule![0]).not.toMatch(/transition:[^;]*background-color/);
  });
});
