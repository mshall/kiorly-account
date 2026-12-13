/**
 * One request key per logical submission, shared by every tab of the browser (Depth Master 03.1: no duplicate lead on a double submit).
 * The key is kept in localStorage for a few minutes next to a fingerprint of what is being sent (who, what product and plan; never kept in the clear). The same fingerprint
 * in a second tab, or after a reload or a timeout, reuses the key, so the platform answers the same reference instead of storing a second lead.
 */
export const IDEM_KEY = 'kiorly-submit-key';
export const IDEM_TTL_MS = 10 * 60_000;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A short non-reversible fingerprint (FNV-1a, 53 bits) of the parts that make two submissions "the same". Not a security measure: the platform stays the authority. */
export function fingerprint(parts: unknown): string {
  const s = JSON.stringify(parts); let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const fresh = (): string => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

/** The submission fingerprint of a payload: its own fields, minus what changes without the visitor changing anything (time, expiry). */
export function payloadFingerprint(payload: Record<string, unknown>): string {
  const { submittedAt: _t, ...rest } = payload as Record<string, unknown> & { commercial?: Record<string, unknown> };
  if (rest.commercial) { const { expiresAt: _e, ...c } = rest.commercial; rest.commercial = c; }
  return fingerprint(rest);
}
export function keyFor(store: Store | null, fp: string, now: Date, make: () => string = fresh): string {
  try {
    const j = JSON.parse(store?.getItem(IDEM_KEY) ?? 'null') as { fp?: string; key?: string; at?: number } | null;
    if (j && j.fp === fp && typeof j.key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(j.key) && typeof j.at === 'number' && now.getTime() - j.at < IDEM_TTL_MS && j.at <= now.getTime() + 60_000) return j.key;
  } catch { /* damaged: a new key */ }
  const key = make();
  try { store?.setItem(IDEM_KEY, JSON.stringify({ fp, key, at: now.getTime() })); } catch { /* storage blocked: this tab still has its own key */ }
  return key;
}
export const forgetKey = (store: Store | null): void => { try { store?.removeItem(IDEM_KEY); } catch { /* nothing to forget */ } };
