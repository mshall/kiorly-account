/**
 * V5-03 server-side sandbox sync for /try/. The Kiorly API keeps one resumable synthetic tenant per prospect
 * (24 h TTL, server-enforced quotas); this module mirrors the browser's tenant to it and resumes it by token.
 * The token is the only credential: it lives in localStorage and in a #resume= link (a fragment is never sent to a server).
 * No network I/O at import; fetch is injected so tests need no server. Failure is silent: the local sandbox keeps working.
 */
import { SANDBOX_STORAGE_KEY, SANDBOX_VERSION, SANDBOX_FLAGS, DEMO_PERSONA_IDS, type DemoPersonaId, type SandboxTenant } from './guided-sandbox';
import { TASK_IDS, validPicks, type TaskId } from './guided';

export const SANDBOX_TOKEN_KEY = `${SANDBOX_STORAGE_KEY}-token`;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

interface ServerTenant { id: string; persona: string; sectors: Record<string, string[]>; stepsUsed: number; resetsUsed: number; createdAt: string; updatedAt: string; expiresAt: string }
export interface ConversionPreview { id: string; copied: { module: string; type: string; product: string }[]; notCopied: string[] }

/** Server tenant → the browser's tenant shape; anything unexpected is dropped, flags are always hard-off. */
export function fromServer(s: ServerTenant): SandboxTenant | null {
  if (!s || typeof s.id !== 'string' || !/^SYN-TENANT-[a-z0-9-]+$/i.test(s.id)) return null;
  const created = Date.parse(s.createdAt); const updated = Date.parse(s.updatedAt);
  if (!Number.isFinite(created) || !Number.isFinite(updated)) return null;
  const sectors: SandboxTenant['sectors'] = {};
  for (const id of TASK_IDS) { const p = s.sectors?.[id]; if (Array.isArray(p)) sectors[id] = validPicks(id, p.filter((x): x is string => typeof x === 'string')); }
  const persona = (DEMO_PERSONA_IDS as readonly string[]).includes(s.persona) ? (s.persona as DemoPersonaId) : 'owner';
  return { v: SANDBOX_VERSION, id: s.id, createdAt: created, updatedAt: updated, personaId: persona, sectors, quota: { stepsUsed: Math.max(0, Math.trunc(s.stepsUsed) || 0), resetsUsed: Math.max(0, Math.trunc(s.resetsUsed) || 0) }, flags: { ...SANDBOX_FLAGS } };
}

export interface TokenStore { get(): string | null; set(t: string): void; clear(): void }
export function browserTokenStore(): TokenStore {
  const s = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
  return { get: () => { try { return s()?.getItem(SANDBOX_TOKEN_KEY) ?? null; } catch { return null; } }, set: (t) => { try { s()?.setItem(SANDBOX_TOKEN_KEY, t); } catch { /* private mode */ } }, clear: () => { try { s()?.removeItem(SANDBOX_TOKEN_KEY); } catch { /* private mode */ } } };
}
/** `#resume=<token>` from the address, if well formed. */
export const tokenFromHash = (hash: string): string | null => { const m = /(?:^#|&)resume=([A-Za-z0-9_-]+)/.exec(hash); return m && TOKEN.test(m[1]!) ? m[1]! : null; };
export const resumeLink = (origin: string, path: string, token: string): string => `${origin}${path}#resume=${token}`;

export interface SandboxSync {
  /** Resume the stored or linked sandbox, or create one. null when the server cannot be reached (the local sandbox carries on). */
  start(hash?: string): Promise<SandboxTenant | null>;
  /** Mirror a local change; serialised, best effort. Resolves to the server's view (quotas are the server's) or null. */
  push(t: SandboxTenant): Promise<SandboxTenant | null>;
  preview(): Promise<ConversionPreview | null>;
  discard(): Promise<void>;
  token(): string | null;
}

export function createSandboxSync(o: { endpoint: string; store: TokenStore; fetchImpl?: typeof fetch }): SandboxSync {
  const f = (): typeof fetch => o.fetchImpl ?? fetch;
  let token: string | null = null; let server: SandboxTenant | null = null; let chain: Promise<unknown> = Promise.resolve();
  const call = async (method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown } | null> => {
    try {
      const res = await f()(`${o.endpoint}${path}`, { method, headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, credentials: 'omit', referrerPolicy: 'no-referrer' });
      let json: unknown = null; try { json = await res.json(); } catch { /* empty body */ }
      return { status: res.status, json };
    } catch { return null; }
  };
  const adopt = (j: unknown): SandboxTenant | null => { const t = fromServer((j as { tenant?: ServerTenant } | null)?.tenant as ServerTenant); if (t) server = t; return t; };
  const create = async (): Promise<SandboxTenant | null> => {
    const r = await call('POST', ''); if (!r || r.status !== 201) return null;
    const t = adopt(r.json); const tok = (r.json as { token?: unknown }).token;
    if (!t || typeof tok !== 'string' || !TOKEN.test(tok)) return null;
    token = tok; o.store.set(tok); return t;
  };
  return {
    token: () => token,
    async start(hash = '') {
      const candidate = tokenFromHash(hash) ?? o.store.get();
      if (candidate && TOKEN.test(candidate)) {
        const r = await call('GET', `/${candidate}`);
        if (!r) return null;
        if (r.status === 200) { token = candidate; o.store.set(candidate); return adopt(r.json); }
        if (r.status === 404 || r.status === 410) o.store.clear(); else return null;
      }
      return create();
    },
    push(t) {
      const run = async (): Promise<SandboxTenant | null> => {
        if (!token) return null;
        const base = server;
        for (const id of TASK_IDS) {
          const mine = t.sectors[id] ?? []; const theirs = base?.sectors[id] ?? [];
          if (mine.join() !== theirs.join()) {
            // a local wipe of every sector is a server reset (the quota counts it); anything else is a picks update
            if (mine.length === 0 && Object.values(t.sectors).every((p) => !p?.length) && t.quota.resetsUsed > (base?.quota.resetsUsed ?? 0)) { const r = await call('POST', `/${token}/reset`); if (r?.status === 200) adopt(r.json); break; }
            const r = await call('PUT', `/${token}/picks`, { sector: id as TaskId, picks: mine }); if (r?.status === 200) adopt(r.json); else if (r) { if (r.status === 410 || r.status === 404) { o.store.clear(); token = null; } break; }
          }
        }
        if (token && t.personaId !== (server?.personaId ?? t.personaId)) { const r = await call('PUT', `/${token}/persona`, { persona: t.personaId }); if (r?.status === 200) adopt(r.json); }
        return server;
      };
      const next = chain.then(run, run); chain = next.catch(() => null); return next;
    },
    async preview() { if (!token) return null; const r = await call('GET', `/${token}/conversion-preview`); return r?.status === 200 ? (r.json as ConversionPreview) : null; },
    async discard() { if (token) await call('DELETE', `/${token}`); token = null; server = null; o.store.clear(); },
  };
}
