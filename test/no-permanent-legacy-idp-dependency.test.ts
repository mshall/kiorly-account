// S16 prohibition guard: "Do not create a permanent legacy dependency" (Cognito is the legacy provider; Keycloak is the target).
// Read-only static guard: it pins nothing and changes no configuration. Three properties, each failing if the property is lost:
//  1. the Cognito / AWS SDK is imported only from a short, shrink-only allowlist of adapter files;
//  2. the Keycloak side never imports anything Cognito (so Cognito can be deleted without touching it);
//  3. the provider switch can reach a Cognito-free end state and can come back (no one-way door, no permanent legacy mode).
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { ALLOWED_MODE_TRANSITIONS, resolvePrimaryProvider, resolveSecondaryProvider } from '../packages/idp-provider/src/modes.js';

const ROOT = resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '_wt', 'coverage', '.next', 'build', 'test', 'tests', '__tests__', 'e2e']);
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) sourceFiles(p, out);
    else if (CODE.test(name) && !/\.(test|spec)\./.test(name) && !name.endsWith('.d.ts')) out.push(relative(ROOT, p));
  }
  return out;
}

const files = sourceFiles(ROOT);
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const importsOf = (src: string) => [...src.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map((m) => m[1]!);

/** Shrink-only: a new file may not join this list without a reviewed change to this test. */
const COGNITO_SDK_ALLOWLIST = [
  'packages/idp-provider/src/adapters/admin/cognito-sdk-admin.ts',
  'scripts/adapters/cognito-adapter.mjs',
];

describe('S16-R009 no permanent legacy provider dependency', () => {
  it('scans a real source tree (the guard cannot pass by scanning nothing)', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files).toContain('packages/idp-provider/src/adapters/cognito.ts');
    expect(files).toContain('packages/idp-provider/src/adapters/keycloak.ts');
  });

  it('the AWS Cognito SDK is imported only from the allowlisted adapter files', () => {
    const importers = files.filter((f) => importsOf(read(f)).some((i) => i.startsWith('@aws-sdk/client-cognito-identity-provider')));
    expect(importers.sort()).toEqual([...COGNITO_SDK_ALLOWLIST].sort());
  });

  it('no Keycloak file imports a Cognito module or the Cognito SDK', () => {
    const keycloakFiles = files.filter((f) => /keycloak/i.test(f));
    expect(keycloakFiles.length).toBeGreaterThan(3);
    for (const f of keycloakFiles) {
      const bad = importsOf(read(f)).filter((i) => /cognito|@aws-sdk/i.test(i));
      expect(bad, `${f} imports ${bad.join(', ')}`).toEqual([]);
    }
  });

  it('the provider switch has a Cognito-free end state and a way back: no one-way door, Cognito is not the only terminal mode', () => {
    expect(resolvePrimaryProvider('KEYCLOAK_ONLY')).toBe('keycloak');
    expect(resolveSecondaryProvider('KEYCLOAK_ONLY')).toBeNull(); // Keycloak-only runs with no Cognito at all
    const edges = new Map<string, string[]>();
    for (const [a, b] of ALLOWED_MODE_TRANSITIONS) edges.set(a, [...(edges.get(a) ?? []), b]);
    const reach = (from: string) => {
      const seen = new Set<string>([from]);
      const q = [from];
      while (q.length) for (const n of edges.get(q.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); }
      return seen;
    };
    expect(reach('COGNITO_ONLY').has('KEYCLOAK_ONLY')).toBe(true); // legacy can be left
    expect(reach('KEYCLOAK_ONLY').has('COGNITO_ONLY')).toBe(true); // and re-entered through rollback
    // no direct cutover: the switch always passes through coexistence or a migration state
    expect(edges.get('COGNITO_ONLY')).toEqual(['COEXISTENCE']);
  });
});
