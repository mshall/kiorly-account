import { describe, it, expect } from 'vitest';
import {
  STORAGE_KEYS, SUPPORT_OFF, chooseLanguage, clearOnSignOut, migrateLegacy, noticeDismissed, readDevice, readGuestChoice, reconcileAtSignIn, resolveConflict, resolveUi,
  safeStore, supportFromFlags, type KeyValueStore,
} from '../src/index';

const ON = supportFromFlags(() => true);
const mem = (seed: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map(Object.entries(seed));
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
};
const lang = (s: KeyValueStore, env: Parameters<typeof resolveUi>[2] = {}, support = ON, app: 'passport' | 'home' = 'passport') => resolveUi(s, app, env, support);

describe('preference resolution matrix (contract order: url, account, device, browser or OS, market, platform)', () => {
  it.each([
    // [name, url, account, device, accept, system, market, expected locale, expected source]
    ['url beats everything', 'fr', 'ar', 'es', 'en', ['en'], 'ar', 'fr', 'url'],
    ['account beats device', null, 'es', 'fr', 'en', ['en'], 'ar', 'es', 'account'],
    ['device beats browser', null, null, 'fr', 'es', ['es'], 'ar', 'fr', 'device'],
    ['accept-language beats system and market', null, null, null, 'fr-CA,en;q=0.5', ['es'], 'ar', 'fr', 'browser'],
    ['system list is used when there is no header', null, null, null, null, ['es-419', 'en'], 'ar', 'es', 'system'],
    ['market default', null, null, null, null, null, 'en', 'en', 'market'],
    ['platform default is Arabic (reported as the market tier)', null, null, null, null, null, null, 'ar', 'market'],
    ['an invalid url is skipped, the account is used', 'zz', 'fr', null, null, null, null, 'fr', 'account'],
    ['hostile url never throws and is skipped', '__proto__', null, 'en', null, null, null, 'en', 'device'],
    ['unsupported browser language falls to the market', null, null, null, 'de,pt;q=0.9', ['de'], 'ar', 'ar', 'market'],
  ] as const)('%s', (_n, url, account, device, accept, system, market, want, source) => {
    const s = mem(device ? { [STORAGE_KEYS.device]: JSON.stringify({ v: 1, l: device, s: 'guest' }) } : {});
    const r = lang(s, { url, account, acceptLanguage: accept, system, market });
    expect([r.lang, r.source, r.persist]).toEqual([want, source, false]);
    expect(r.dir).toBe(want === 'ar' ? 'rtl' : 'ltr');
  });
  it('with fr and es OFF the same inputs resolve to ar or en only and report the reason', () => {
    const r = lang(mem(), { url: 'fr', account: 'es', acceptLanguage: 'fr,en;q=0.5' }, SUPPORT_OFF);
    expect(r.lang).toBe('en');
    expect(r.rejected.map((x) => x.reason)).toEqual(['disabled', 'disabled']);
  });
  it('corrupted stored values are ignored, never fatal', () => {
    for (const bad of ['{', 'null', '[]', '{"v":2,"l":"fr","s":"guest"}', '{"v":1,"l":"xx","s":"guest"}', '{"v":1,"l":"fr","s":"other"}', '"fr"', '\u0000']) {
      const r = lang(mem({ [STORAGE_KEYS.device]: bad }), { acceptLanguage: 'es' });
      expect(r.lang, bad).toBe('es');
    }
  });
});

describe('the six language storage keys unify without losing a saved value', () => {
  it('a saved Passport value (kx-lang) becomes the device preference and stays in place', () => {
    const s = mem({ 'kx-lang': 'ar' });
    expect(migrateLegacy(s, 'passport')).toEqual({ v: 1, l: 'ar', s: 'guest' });
    expect(s.data.get('kx-lang')).toBe('ar'); // never deleted
    expect(s.data.get(STORAGE_KEYS.migrated)).toBe('1');
    expect(lang(s).lang).toBe('ar');
  });
  it('a saved Home value (kh.lang) is read by Home; the other app value is the fallback', () => {
    expect(lang(mem({ 'kh.lang': 'en' }), {}, ON, 'home').lang).toBe('en');
    expect(lang(mem({ 'kx-lang': 'fr', 'kh.lang': 'es' }), {}, ON, 'home').lang).toBe('es');
    expect(lang(mem({ 'kx-lang': 'fr' }), {}, ON, 'home').lang).toBe('fr');
  });
  it('a legacy value that is not valid or not selectable is ignored but kept', () => {
    const s = mem({ 'kh.lang': 'fr' });
    expect(lang(s, {}, SUPPORT_OFF, 'home').lang).not.toBe('fr');
    expect(s.data.get('kh.lang')).toBe('fr');
    expect(lang(mem({ 'kx-lang': 'klingon' })).lang).toBe('ar');
  });
  it('a write goes to the unified record and mirrors the legacy key; reading is stable (no ping-pong)', () => {
    const s = mem();
    chooseLanguage(s, 'passport', 'fr', ON, false);
    expect(readDevice(s)).toEqual({ v: 1, l: 'fr', s: 'guest' });
    expect(s.data.get('kx-lang')).toBe('fr');
    expect(lang(s).lang).toBe('fr');
    expect(lang(s).lang).toBe('fr');
  });
  it('a newer legacy write by an older bundle on the same origin wins over the stale record', () => {
    const s = mem();
    chooseLanguage(s, 'passport', 'fr', ON, false);
    s.setItem('kx-lang', 'en');
    expect(lang(s).lang).toBe('en');
  });
  it('blocked storage behaves as empty storage that forgets, and never throws', () => {
    const boom: KeyValueStore = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    const s = safeStore(boom);
    expect(() => chooseLanguage(s, 'passport', 'fr', ON, false)).not.toThrow();
    expect(lang(s, { acceptLanguage: 'es' }).lang).toBe('es');
    expect(safeStore(undefined).getItem('x')).toBeNull();
  });
});

describe('twelve language transitions', () => {
  it('T01 first visit, no signal: Arabic by the platform default, nothing written', () => {
    const s = mem();
    expect(lang(s).lang).toBe('ar');
    expect(s.data.has(STORAGE_KEYS.device)).toBe(false);
    expect(s.data.has('kx-lang')).toBe(false);
  });
  it('T02 first visit with a French browser: French for this view, still nothing written (a view choice is not a preference)', () => {
    const s = mem();
    expect(lang(s, { acceptLanguage: 'fr-FR,fr;q=0.9' }).lang).toBe('fr');
    expect(s.data.has(STORAGE_KEYS.device)).toBe(false);
  });
  it('T03 a guest picks a language: device record, legacy mirror and a pending carry-over are written', () => {
    const s = mem();
    const r = chooseLanguage(s, 'passport', 'es', ON, false, () => 1000);
    expect(r).toMatchObject({ ok: true, lang: 'es', persistToAccount: false });
    expect(readGuestChoice(s)).toEqual({ l: 'es', at: 1000 });
  });
  it('T04 sign-in with a pending guest choice and an account that agrees: nothing to decide, the choice is consumed', () => {
    const s = mem();
    chooseLanguage(s, 'passport', 'es', ON, false);
    expect(reconcileAtSignIn(s, 'passport', 'es', ON)).toMatchObject({ kind: 'account', ui: 'es', writeAccount: false, notice: null });
    expect(readGuestChoice(s)).toBeNull();
    expect(readDevice(s)).toEqual({ v: 1, l: 'es', s: 'account' });
  });
  it('T05 sign-in with a guest choice that differs from the saved account language: the guest choice controls this device, the account is NOT rewritten, a notice appears', () => {
    const s = mem();
    chooseLanguage(s, 'passport', 'fr', ON, false);
    const out = reconcileAtSignIn(s, 'passport', 'ar', ON);
    expect(out).toMatchObject({ kind: 'guest-conflict', ui: 'fr', writeAccount: false, notice: { account: 'ar', guest: 'fr' } });
    expect(readGuestChoice(s)).toBeNull(); // consumed: it cannot rewrite the account later
    expect(lang(s, { account: 'ar' }, ON).lang).toBe('ar'); // contract order stays account-first for a plain resolution, the screen keeps the chosen language through the provider state
  });
  it('T06 sign-in without a guest choice: the saved account language is used and copied to the device as an account value', () => {
    const s = mem();
    expect(reconcileAtSignIn(s, 'passport', 'fr', ON)).toMatchObject({ kind: 'account', ui: 'fr', writeAccount: false });
    expect(readDevice(s)).toEqual({ v: 1, l: 'fr', s: 'account' });
  });
  it('T07 a signed-in person opens a shared /fr link while the account says Arabic: French for this view only, nothing written anywhere', () => {
    const s = mem();
    reconcileAtSignIn(s, 'passport', 'ar', ON);
    const before = JSON.stringify([...s.data]);
    const r = lang(s, { url: 'fr', account: 'ar' });
    expect([r.lang, r.source, r.persist]).toEqual(['fr', 'url', false]);
    expect(JSON.stringify([...s.data])).toBe(before);
  });
  it('T08 a signed-in person picks a language in the menu: stored on the device as an account value and flagged for the profile write', () => {
    const s = mem();
    reconcileAtSignIn(s, 'passport', 'ar', ON);
    expect(chooseLanguage(s, 'passport', 'es', ON, true)).toMatchObject({ ok: true, lang: 'es', persistToAccount: true });
    expect(readDevice(s)).toEqual({ v: 1, l: 'es', s: 'account' });
    expect(readGuestChoice(s)).toBeNull();
  });
  it('T09 the conflict is settled by the person: keep the guest language and save it, or return to the account language (never silently)', () => {
    const a = mem(); chooseLanguage(a, 'passport', 'fr', ON, false);
    const o = reconcileAtSignIn(a, 'passport', 'ar', ON);
    if (o.kind !== 'guest-conflict') throw new Error('expected a conflict');
    expect(noticeDismissed(a, o.notice)).toBe(false);
    expect(resolveConflict(a, 'passport', o.notice, 'guest')).toEqual({ ui: 'fr', writeAccount: true });
    expect(noticeDismissed(a, o.notice)).toBe(true);
    expect(readDevice(a)).toEqual({ v: 1, l: 'fr', s: 'account' });
    const b = mem(); chooseLanguage(b, 'passport', 'fr', ON, false);
    const o2 = reconcileAtSignIn(b, 'passport', 'ar', ON);
    if (o2.kind !== 'guest-conflict') throw new Error('expected a conflict');
    expect(resolveConflict(b, 'passport', o2.notice, 'account')).toEqual({ ui: 'ar', writeAccount: false });
  });
  it('T10 sign-out on a shared device: a language copied from the profile is cleared, a deliberate device default stays', () => {
    const personal = mem();
    reconcileAtSignIn(personal, 'passport', 'fr', ON);
    clearOnSignOut(personal, 'passport');
    expect(readDevice(personal)).toBeNull();
    expect(personal.data.has('kx-lang')).toBe(false);
    expect(lang(personal).lang).toBe('ar'); // the next person does not inherit French
    const deliberate = mem();
    chooseLanguage(deliberate, 'passport', 'es', ON, false);
    clearOnSignOut(deliberate, 'passport');
    expect(readDevice(deliberate)).toEqual({ v: 1, l: 'es', s: 'guest' });
    expect(readGuestChoice(deliberate)).toBeNull();
  });
  it('T11 a language is switched off after it was saved (flag OFF): it is skipped with a reason, the stored value is kept for when it returns', () => {
    const s = mem();
    chooseLanguage(s, 'passport', 'fr', ON, false);
    const r = lang(s, {}, SUPPORT_OFF);
    expect(r.lang).not.toBe('fr');
    expect(r.rejected.some((x) => x.reason === 'disabled')).toBe(true);
    expect(lang(s, {}, ON).lang).toBe('fr');
  });
  it('T12 a choice for a language that is not available is refused and writes nothing; unknown and hostile values too', () => {
    const s = mem();
    expect(chooseLanguage(s, 'passport', 'fr', SUPPORT_OFF, false)).toMatchObject({ ok: false, reason: 'disabled', persistToAccount: false });
    expect(chooseLanguage(s, 'passport', 'de', ON, false)).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(chooseLanguage(s, 'passport', { toString: () => 'fr' }, ON, false)).toMatchObject({ ok: false });
    expect(chooseLanguage(s, 'passport', '__proto__', ON, true)).toMatchObject({ ok: false });
    expect([...s.data.keys()]).toEqual([]);
  });
});
