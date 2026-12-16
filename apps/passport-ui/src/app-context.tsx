import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Api, Account, Meta } from './api';
import { ApiError } from './api';
import type { Auth, AuthConfig } from './auth';
import { Dialog, Loading } from './ui';
import { StepUpPanel } from './pages/StepUp';
import { useI18n } from './i18n';
import { supportFromSelectable } from '@kiorly/locale';

export interface AppValue {
  api: Api; auth: Auth; cfg: AuthConfig;
  account: Account; reloadAccount: () => Promise<void>; meta: Meta | null;
  /** Runs `fn`; if the API answers step_up_required, shows the step-up dialog and retries once. */
  withStepUp: <T>(fn: () => Promise<T>) => Promise<T>;
  signOut: () => void;
}
const Ctx = createContext<AppValue | null>(null);
export const useApp = (): AppValue => { const v = useContext(Ctx); if (!v) throw new Error('useApp outside AppProvider'); return v; };

/** Loads the signed-in account + policy once, owns the step-up dialog. Renders children only when the account is known. */
export function AppProvider({ api, auth, cfg, children, onAuthError }: { api: Api; auth: Auth; cfg: AuthConfig; children: ReactNode; onAuthError: () => void }) {
  const { t, lang, adoptAccount, bindPersist, clearForSignOut, setSupport } = useI18n();
  const [account, setAccount] = useState<Account>();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [failed, setFailed] = useState(false);
  const [prompt, setPrompt] = useState<{ resolve: () => void; reject: (e: unknown) => void } | null>(null);
  const localeApplied = useRef(false);
  // adoptAccount changes identity whenever the language support changes; the load below must run once per api, never because of it
  const adopt = useRef(adoptAccount);
  adopt.current = adoptAccount;

  const reloadAccount = useCallback(async () => { setAccount(await api.account()); }, [api]);
  useEffect(() => {
    let live = true;
    Promise.all([api.account(), api.meta().catch(() => null)]).then(([a, m]) => {
      if (!live) return;
      setAccount(a); setMeta(m);
      if (m?.i18n) setSupport(supportFromSelectable(m.i18n.selectable));
      if (!localeApplied.current) {
        localeApplied.current = true;
        // saved profile language vs a deliberate guest choice: the documented conflict rule lives in @kiorly/locale (reconcileAtSignIn)
        const out = adopt.current(a.locale_full ?? a.locale);
        if (out.writeAccount) void api.updateProfile({ locale: out.ui }).then(() => setAccount((cur) => (cur ? { ...cur, locale: out.ui, locale_full: out.ui } : cur))).catch(() => undefined);
      }
    }, (e) => { if (live) { if (e instanceof ApiError && e.status === 401) onAuthError(); else setFailed(true); } });
    return () => { live = false; };
  }, [api, onAuthError, setSupport]);
  // an explicit language choice by a signed-in person is saved to the profile (and only then); nothing else is replayed
  useEffect(() => {
    bindPersist((l) => { void api.updateProfile({ locale: l }).then(() => setAccount((cur) => (cur ? { ...cur, locale: l, locale_full: l } : cur))).catch(() => undefined); });
    return () => bindPersist(null);
  }, [api, bindPersist]);

  const withStepUp = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'step_up_required') throw e;
      await new Promise<void>((resolve, reject) => setPrompt({ resolve, reject }));
      return fn();
    }
  }, []);

  const value = useMemo<AppValue | null>(() => account ? { api, auth, cfg, account, reloadAccount, meta, withStepUp, signOut: () => { clearForSignOut(); auth.signOut(lang); } } : null, [api, auth, cfg, account, reloadAccount, meta, withStepUp, lang, clearForSignOut]);
  if (failed) return <p role="alert" className="center-note">{t('err.unknown')}</p>;
  if (!value) return <Loading />;
  return (
    <Ctx.Provider value={value}>
      {children}
      {prompt ? (
        <Dialog title={t('su.title')} onClose={() => { prompt.reject(new ApiError(0, 'cancelled')); setPrompt(null); }}>
          <StepUpPanel embedded onDone={() => { prompt.resolve(); setPrompt(null); }} />
        </Dialog>
      ) : null}
    </Ctx.Provider>
  );
}
