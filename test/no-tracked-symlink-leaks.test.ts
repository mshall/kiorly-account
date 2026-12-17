import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Governance guard (S26 discovery baseline): the repo must never track a symlink
 * that carries an absolute machine path or points outside the repository.
 * Commit 15472556 accidentally committed `apps/kiorly-site/node_modules` ->
 * `/Users/.../kiorex-account/apps/kiorly-site/node_modules`; a follow-up
 * `chore(governance)` commit removed it. This test fails if that leak class returns.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export type IndexEntry = { mode: string; path: string };
export type SymlinkEntry = { path: string; target: string };

/** Parse `git ls-files -s -z` output into mode + path records. */
export function parseIndex(lsFilesZ: string): IndexEntry[] {
  return lsFilesZ
    .split('\0')
    .filter(Boolean)
    .map((record) => {
      const tab = record.indexOf('\t');
      const mode = record.slice(0, tab).split(' ')[0]!;
      return { mode, path: record.slice(tab + 1) };
    });
}

/** A tracked symlink is leaky when its target is absolute (posix or windows) or resolves outside the repo. */
export function leakySymlinks(symlinks: SymlinkEntry[]): string[] {
  return symlinks
    .filter(({ path: p, target }) => {
      if (path.posix.isAbsolute(target) || path.win32.isAbsolute(target)) return true;
      // join/normalize keep the result repo-relative (path.resolve would anchor to process.cwd()).
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(p), target.replace(/\\/g, '/')));
      return resolved === '..' || resolved.startsWith('../');
    })
    .map(({ path: p, target }) => `${p} -> ${target}`);
}

function trackedSymlinks(): SymlinkEntry[] {
  const index = execFileSync('git', ['ls-files', '-s', '-z'], { cwd: ROOT, encoding: 'utf8' });
  return parseIndex(index)
    .filter((e) => e.mode === '120000')
    .map((e) => ({ path: e.path, target: execFileSync('git', ['cat-file', '-p', `:${e.path}`], { cwd: ROOT, encoding: 'utf8' }) }));
}

describe('no tracked absolute-path symlink leaks', () => {
  it('the index tracks no symlink with an absolute or out-of-repo target', () => {
    expect(leakySymlinks(trackedSymlinks())).toEqual([]);
  });

  it('detector flags the historic apps/kiorly-site/node_modules leak and allows in-repo links', () => {
    expect(parseIndex('120000 abc 0\tapps/x/node_modules\0')).toEqual([{ mode: '120000', path: 'apps/x/node_modules' }]);
    expect(
      leakySymlinks([
        {
          path: 'apps/kiorly-site/node_modules',
          target: '/Users/shall/Documents/Peraonal/Work/kiorex-v2/kiorex-account/apps/kiorly-site/node_modules',
        },
        { path: 'apps/x/link', target: '../../../outside' },
        { path: 'apps/x/link-win', target: 'C:\\Users\\somebody\\node_modules' },
      ]),
    ).toEqual([
      'apps/kiorly-site/node_modules -> /Users/shall/Documents/Peraonal/Work/kiorex-v2/kiorex-account/apps/kiorly-site/node_modules',
      'apps/x/link -> ../../../outside',
      'apps/x/link-win -> C:\\Users\\somebody\\node_modules',
    ]);
    expect(
      leakySymlinks([
        { path: 'apps/kiorly-site/node_modules', target: '../../node_modules' },
        { path: 'apps/x/link', target: './file.txt' },
      ]),
    ).toEqual([]);
  });
});
