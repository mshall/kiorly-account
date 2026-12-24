import { describe, it, expect } from 'vitest';
import { passportBundle } from '../src/account-ui.js';
import { accountGuidesDir, readGuideTexts } from '../src/guides-source.js';
import { REPO_ROOT } from '../src/config.js';

describe('Passport UI bundle: account guides', () => {
  it('reads the account-holder guides only (9 guides x 4 languages)', () => {
    expect(readGuideTexts(accountGuidesDir(REPO_ROOT)).length).toBe(36);
    expect(readGuideTexts('/nonexistent-guides-dir')).toEqual([]);
  });
  it('the production esbuild bundle contains the guide text and the viewer styles (not only the vite test build)', async () => {
    const b = await passportBundle();
    expect(b.js).toContain('Add, confirm or remove your e-mail address');
    expect(b.css).toContain('kui-guides');
  }, 60_000);
});
