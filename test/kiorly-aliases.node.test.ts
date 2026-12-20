import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RetiredAliasError, assertNewUsersAllowed, loadAliases } from '../scripts/lib/kiorly-aliases.js';

describe('Kiorly alias inventory', () => {
  it('lists owner, reason, and retirement for every alias', () => {
    const doc = loadAliases();
    assert.ok(doc.aliases.length >= 3);
    for (const a of doc.aliases) {
      assert.ok(a.host);
      assert.ok(a.owner);
      assert.ok(a.reason);
      assert.ok(['active', 'retired', 'planned'].includes(a.status));
      assert.equal(typeof a.newUsersAllowed, 'boolean');
    }
    const retired = doc.aliases.find((a) => a.host === 'passport.test.kiorly.com');
    assert.ok(retired);
    assert.equal(retired.status, 'retired');
    assert.equal(retired.newUsersAllowed, false);
    assert.equal(retired.replacement, 'passport.test.kiorly.com');
  });

  it('forbids new users on retired passport.test.kiorly.com', () => {
    assert.throws(() => assertNewUsersAllowed('passport.test.kiorly.com'), RetiredAliasError);
    assert.throws(() => assertNewUsersAllowed('passport.test.kiorly.com'), /no new users|retired/i);
    assert.doesNotThrow(() => assertNewUsersAllowed('passport.test.kiorly.com'));
  });
});
