import { explicitLocaleChoice, resolveLocale, type Resolution } from '@kiorly/contracts/i18n';
import { dirOfLang, normalizeLang, type Lang, type Support } from './languages.js';

/**
 * Shared language preference model for Passport and Kiorly Home (replaces two private ar/en storage schemes).
 *
 * Six language-related storage keys, one model:
 *   kx-lang               legacy Passport value (plain code). Read for migration, mirrored on write so nothing saved is lost.
 *   kh.lang               legacy Home value. Same treatment.
 *   kiorly.lang           the device preference {v, l, s}: s is "guest" (a deliberate choice on this device) or "account" (copied from the profile).
 *   kiorly.lang.guest     a deliberate choice made while signed out {l, at}, waiting to be reconciled at sign-in.
 *   kiorly.lang.migrated  marker: legacy keys were folded into kiorly.lang once.
 *   kiorly.lang.notice    the language-conflict notice was dismissed for this pair of languages.
 * Theme and the other Home keys (kh.theme, kh.last, kh.method) are not language state and stay as they are.
 */
export const STORAGE_KEYS = Object.freeze({
  legacyPassport: 'kx-lang',
  legacyHome: 'kh.lang',
  device: 'kiorly.lang',
  guest: 'kiorly.lang.guest',
  migrated: 'kiorly.lang.migrated',
  notice: 'kiorly.lang.notice',
} as const);

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export type LegacyApp = 'passport' | 'home';
export type DeviceSource = 'guest' | 'account';
export interface DeviceRecord { v: 1; l: Lang; s: DeviceSource }

/** A store that never throws: blocked storage (private mode, quota, disabled cookies) behaves as an empty one that forgets. */
export function safeStore(raw: KeyValueStore | undefined | null): KeyValueStore {
  const guard = <T,>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };
  return {
    getItem: (k) => (raw ? guard(() => raw.getItem(k), null) : null),
    setItem: (k, v) => { if (raw) guard(() => raw.setItem(k, v), undefined); },
    removeItem: (k) => { if (raw) guard(() => raw.removeItem(k), undefined); },
  };
}

const parseJson = (s: string | null): unknown => { if (!s) return null; try { return JSON.parse(s); } catch { return null; } };
const legacyKey = (app: LegacyApp) => (app === 'passport' ? STORAGE_KEYS.legacyPassport : STORAGE_KEYS.legacyHome);
const otherLegacyKey = (app: LegacyApp) => (app === 'passport' ? STORAGE_KEYS.legacyHome : STORAGE_KEYS.legacyPassport);

export function readDevice(store: KeyValueStore): DeviceRecord | null {
  const j = parseJson(store.getItem(STORAGE_KEYS.device)) as { v?: unknown; l?: unknown; s?: unknown } | null;
  if (!j || typeof j !== 'object' || j.v !== 1) return null;
  const l = normalizeLang(j.l);
  if (!l || (j.s !== 'guest' && j.s !== 'account')) return null; // corrupted: ignored, never fatal
  return { v: 1, l, s: j.s };
}

/**
 * One-time fold of the legacy keys into the device record. Existing saved values are preserved: the legacy values are never deleted, and a
 * legacy value counts as a deliberate guest choice (the old UI only ever wrote it from a switcher or a profile copy).
 */
export function migrateLegacy(store: KeyValueStore, app: LegacyApp): DeviceRecord | null {
  const existing = readDevice(store);
  if (existing) {
    // an older bundle on the same origin may still write its own key: a value that differs from the mirror we wrote is the newer deliberate choice
    const own = normalizeLang(store.getItem(legacyKey(app)));
    if (own && own !== existing.l) { const rec: DeviceRecord = { v: 1, l: own, s: 'guest' }; store.setItem(STORAGE_KEYS.device, JSON.stringify(rec)); return rec; }
    return existing;
  }
  if (store.getItem(STORAGE_KEYS.migrated) === '1') return null;
  const own = normalizeLang(store.getItem(legacyKey(app)));
  const other = normalizeLang(store.getItem(otherLegacyKey(app)));
  const l = own ?? other;
  store.setItem(STORAGE_KEYS.migrated, '1');
  if (!l) return null;
  const rec: DeviceRecord = { v: 1, l, s: 'guest' };
  store.setItem(STORAGE_KEYS.device, JSON.stringify(rec));
  return rec;
}

function writeDevice(store: KeyValueStore, app: LegacyApp, l: Lang, s: DeviceSource): void {
  store.setItem(STORAGE_KEYS.device, JSON.stringify({ v: 1, l, s } satisfies DeviceRecord));
  store.setItem(legacyKey(app), l); // mirror: an older bundle on the same origin still reads its own key
}

export interface ResolveEnv {
  /** Language named by the URL of this view (a shared /fr link, ?lang=, ui_locales). View only. */
  url?: string | null;
  /** Saved authenticated preference (profile language). Pass only for an authenticated session. */
  account?: string | null;
  acceptLanguage?: string | null;
  system?: readonly string[] | null;
  market?: string | null;
}

export interface UiResolution extends Resolution { lang: Lang; dir: 'rtl' | 'ltr' }

/**
 * Preference resolution (contract order): URL for this view, the account preference, the device preference, a supported browser or OS language,
 * the market default, Arabic. A guest's deliberate choice that is still pending at sign-in is applied by `reconcileAtSignIn`, not here.
 */
export function resolveUi(store: KeyValueStore, app: LegacyApp, env: ResolveEnv, support: Support): UiResolution {
  const dev = migrateLegacy(store, app);
  const r = resolveLocale({ url: env.url, account: env.account, device: dev?.l ?? null, acceptLanguage: env.acceptLanguage, system: env.system, market: env.market ?? 'ar' }, undefined, support);
  const lang = r.locale as Lang;
  return { ...r, lang, dir: dirOfLang(lang) };
}

export interface ChoiceResult { ok: boolean; lang?: Lang; persistToAccount: boolean; reason?: 'invalid' | 'unsupported' | 'disabled' }
/**
 * The user picks a language in a switcher or in settings: the only action that writes a preference.
 * Signed out: stored on the device as a deliberate guest choice (and remembered for sign-in). Signed in: stored on the device (account source)
 * and the caller writes it to the profile (`persistToAccount`). The caller must never replay a write, resend a code or renew consent because of it.
 */
export function chooseLanguage(store: KeyValueStore, app: LegacyApp, value: unknown, support: Support, signedIn: boolean, now: () => number = Date.now): ChoiceResult {
  const c = explicitLocaleChoice(value, undefined, support);
  if (!c.ok) return { ok: false, persistToAccount: false, reason: c.reason };
  const lang = c.locale as Lang;
  if (signedIn) { writeDevice(store, app, lang, 'account'); }
  else {
    writeDevice(store, app, lang, 'guest');
    store.setItem(STORAGE_KEYS.guest, JSON.stringify({ l: lang, at: now() }));
  }
  return { ok: true, lang, persistToAccount: signedIn };
}

export interface PendingGuestChoice { l: Lang; at: number }
export function readGuestChoice(store: KeyValueStore): PendingGuestChoice | null {
  const j = parseJson(store.getItem(STORAGE_KEYS.guest)) as { l?: unknown; at?: unknown } | null;
  const l = j ? normalizeLang(j.l) : null;
  return j && l && typeof j.at === 'number' ? { l, at: j.at } : null;
}

export type ReconcileOutcome =
  | { kind: 'account'; ui: Lang; writeAccount: false; notice: null }
  | { kind: 'guest-adopted'; ui: Lang; writeAccount: true; notice: null }
  | { kind: 'guest-conflict'; ui: Lang; writeAccount: false; notice: { account: Lang; guest: Lang } };

/**
 * Conflict rule when a deliberate guest choice meets authentication (documented, one sentence each):
 *  1. No pending guest choice: the saved account language is used.
 *  2. A guest choice and no saved account language: the guest choice is adopted and written to the profile (an explicit user action).
 *  3. A guest choice equal to the account language: nothing to decide.
 *  4. A guest choice that differs from a saved account language: the guest choice controls the screen on THIS device for this visit, the saved
 *     account language is NOT overwritten, and a one-time notice lets the person pick "use my account language" or "keep this language and save it".
 * The pending guest choice is consumed in every case, so it cannot rewrite the account later.
 */
export function reconcileAtSignIn(store: KeyValueStore, app: LegacyApp, accountLocale: string | null | undefined, support: Support): ReconcileOutcome {
  // a pending choice made while signed out, or a device language that is still a deliberate guest value (source "guest", including a migrated legacy key)
  const pending = readGuestChoice(store);
  const dev = migrateLegacy(store, app);
  const guest = pending ?? (dev && dev.s === 'guest' ? { l: dev.l, at: 0 } : null);
  store.removeItem(STORAGE_KEYS.guest);
  const account = accountLocale ? normalizeLang(accountLocale) : null;
  const accountOk = account && support[account]?.selectable === true ? account : null;
  const guestOk = guest && support[guest.l]?.selectable === true ? guest.l : null;
  if (!guestOk) {
    if (accountOk) writeDevice(store, app, accountOk, 'account');
    return { kind: 'account', ui: accountOk ?? (readDevice(store)?.l ?? 'ar'), writeAccount: false, notice: null };
  }
  if (!accountOk) { writeDevice(store, app, guestOk, 'account'); return { kind: 'guest-adopted', ui: guestOk, writeAccount: true, notice: null }; }
  if (guestOk === accountOk) { writeDevice(store, app, accountOk, 'account'); return { kind: 'account', ui: accountOk, writeAccount: false, notice: null }; }
  writeDevice(store, app, guestOk, 'guest');
  return { kind: 'guest-conflict', ui: guestOk, writeAccount: false, notice: { account: accountOk, guest: guestOk } };
}

/** The person resolved the conflict notice: either keep the guest language and save it to the account, or go back to the account language. */
export function resolveConflict(store: KeyValueStore, app: LegacyApp, notice: { account: Lang; guest: Lang }, take: 'account' | 'guest'): { ui: Lang; writeAccount: boolean } {
  store.setItem(STORAGE_KEYS.notice, `${notice.account}>${notice.guest}`);
  if (take === 'guest') { writeDevice(store, app, notice.guest, 'account'); return { ui: notice.guest, writeAccount: true }; }
  writeDevice(store, app, notice.account, 'account');
  return { ui: notice.account, writeAccount: false };
}
export const noticeDismissed = (store: KeyValueStore, n: { account: Lang; guest: Lang }): boolean => store.getItem(STORAGE_KEYS.notice) === `${n.account}>${n.guest}`;

/**
 * Sign-out on a possibly shared device: a language that came from the person's profile (source "account") is removed, so the next person does
 * not inherit it. A deliberate device default chosen while signed out (source "guest") stays. Legacy mirrors follow the same rule.
 */
export function clearOnSignOut(store: KeyValueStore, app: LegacyApp): void {
  const dev = readDevice(store);
  store.removeItem(STORAGE_KEYS.guest);
  store.removeItem(STORAGE_KEYS.notice);
  if (dev && dev.s === 'account') {
    store.removeItem(STORAGE_KEYS.device);
    store.removeItem(legacyKey(app));
    store.setItem(STORAGE_KEYS.migrated, '1'); // do not resurrect the mirror from a legacy key later
  }
}
