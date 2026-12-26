import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Api } from './api';
import type { Auth, AuthConfig } from './auth';
import { AppProvider, useApp } from './app-context';
import { useI18n, type TKey } from './i18n';
import { Link, navigate, useRoute } from './router';
import { Loading, ToastProvider, Alert, Button, PulseLine } from './ui';
import { safeReturn } from './util';
import { LanguageMenu, LanguageNotices } from './lang-menu';
import { withLocaleHint } from '@kiorly/locale';
import { KiorlyLogo } from './brand/kiorly-logo';
import { HomePage } from './pages/Home';
import { SecurityPage } from './pages/Security';
import { FamilyPage } from './pages/Family';
import { LinkedPage } from './pages/Linked';
import { PhonePage } from './pages/Phone';
import { OpsLinksPage } from './pages/OpsLinks';
import { OpsMfaPage } from './pages/OpsMfa';
import { OpsLimitsPage } from './pages/OpsLimits';
import { OpsKiorlyRolesPage } from './pages/OpsKiorlyRoles';
import { OpsIdpPage } from './pages/OpsIdp';
import { OrgsPage } from './pages/Orgs';
import { PrivacyPage } from './pages/Privacy';
import { AppsPage } from './pages/Apps';
import { WorkspacesPage } from './pages/Workspaces';
import { StepUpPage } from './pages/StepUp';
import { HelpPage } from './pages/Help';

type Theme = 'light' | 'dark' | 'system';
/** LIGHT is the default (founder, 24 Nov 2026). Only an explicit Dark / System choice is stored (`kx-theme`, per origin) and restored; the boot script in the HTML shell applies it before first paint. */
function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => { try { const v = localStorage.getItem('kx-theme'); return v === 'dark' || v === 'system' ? v : 'light'; } catch { return 'light'; } });
  const setTheme = (next: Theme) => {
    setThemeState(next);
    document.documentElement.dataset.theme = next === 'system' ? 'auto' : next; // 'auto' = follow the OS (tokens.css)
    try { localStorage.setItem('kx-theme', next); } catch { /* storage blocked: applies to this visit only */ }
  };
  return [theme, setTheme];
}

/** Kiorly logo (Unified Brand Identity V1.0): the shared founder component, never mirrored in RTL. Colours follow html[data-theme] (theme="auto" uses the token variables). */
function Brand({ height = 64 }: { height?: number }) {
  return <span className="brand" dir="ltr"><KiorlyLogo product="core" size={Math.round(height * 0.66)} title="Kiorly Passport" /></span>;
}

function Toolbar() {
  const { t } = useI18n();
  const [theme, setTheme] = useTheme();
  return (
    <div className="toolbar">
      <label className="sr-only" htmlFor="kx-theme">{t('app.theme')}</label>
      <select id="kx-theme" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
        <option value="light">{t('theme.light')}</option><option value="dark">{t('theme.dark')}</option><option value="system">{t('theme.system')}</option>
      </select>
      <LanguageMenu />
    </div>
  );
}

const NAV: Array<{ to: string; key: TKey; ops?: boolean; hidden?: boolean }> = [
  { to: '/account', key: 'nav.home' }, { to: '/account/security', key: 'nav.security' }, { to: '/account/family', key: 'nav.family' },
  { to: '/account/linked', key: 'nav.linked' }, { to: '/account/orgs', key: 'nav.orgs' }, { to: '/account/workspaces', key: 'nav.workspaces' }, { to: '/account/privacy', key: 'nav.privacy' },
  { to: '/account/apps', key: 'nav.apps' }, { to: '/account/help', key: 'nav.help' }, { to: '/account/ops/links', key: 'nav.ops', ops: true }, { to: '/account/ops/mfa', key: 'nav.mfa', ops: true }, { to: '/account/ops/limits', key: 'nav.limits', ops: true }, { to: '/account/ops/kiorly-roles', key: 'nav.kiorlyRoles', ops: true },
  { to: '/account/ops/idp', key: 'nav.idp', ops: true },
  { to: '/account/phone', key: 'phone.title', hidden: true }, // reached from the number card on Account; no tab, but the page keeps its own title
];

function Shell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { account, signOut } = useApp();
  const { path } = useRoute();
  const isOps = account.roles.some((r) => r === 'ops_admin' || r === 'super_admin');
  // WCAG 2.4.2: one title per screen (section name from the existing nav labels, then the product name)
  const section = NAV.find((n) => n.to === path);
  useEffect(() => { document.title = section ? `${t(section.key)} - Kiorly Passport` : 'Kiorly Passport'; }, [section, t]);
  return (
    <>
      <a className="skip" href="#main">{t('app.skip')}</a>
      <header className="topbar">
        <Link to="/account" className="brand-link" aria-label="Kiorly Passport"><Brand /></Link>
        <Toolbar />
        <span className="kx-avatar" aria-hidden="true" title={account.name ?? undefined}>{(Array.from((account.name ?? '').trim())[0] ?? '·').toUpperCase()}</span>
        <Button variant="ghost" onClick={signOut}>{t('app.signOut')}</Button>
      </header>
      <nav className="tabs" aria-label={t('app.mainNav')}>
        {NAV.filter((n) => !n.hidden && (!n.ops || isOps)).map((n) => (
          <Link key={n.to} to={n.to} aria-current={path === n.to ? 'page' : undefined} className={path === n.to ? 'tab active' : 'tab'}>{t(n.key)}</Link>
        ))}
      </nav>
      <main id="main" tabIndex={-1}><LanguageNotices />{children}</main>
      <footer className="foot"><span>{t('app.devNote')}</span></footer>
    </>
  );
}

function Routes() {
  const { path } = useRoute();
  const { t } = useI18n();
  switch (path) {
    case '/account': return <HomePage />;
    case '/account/security': return <SecurityPage />;
    case '/account/family': return <FamilyPage />;
    case '/account/linked': return <LinkedPage />;
    case '/account/phone': return <PhonePage />;
    case '/account/orgs': return <OrgsPage />;
    case '/account/privacy': return <PrivacyPage />;
    case '/account/apps': return <AppsPage />;
    case '/account/workspaces': return <WorkspacesPage />;
    case '/account/help': return <HelpPage />;
    case '/account/step-up': return <StepUpPage />;
    case '/account/ops/links': return <OpsLinksPage />;
    case '/account/ops/mfa': return <OpsMfaPage />;
    case '/account/ops/limits': return <OpsLimitsPage />;
    case '/account/ops/kiorly-roles': return <OpsKiorlyRolesPage />;
    case '/account/ops/idp': return <OpsIdpPage />;
    default: return <div className="card hero-card kx-404"><div className="hero"><span aria-hidden="true"><PulseLine size={24} label="" /></span><h1>404</h1><p className="lead">{t('app.notFound')}</p><Link to="/account" className="btn btn-primary">{t('nav.home')}</Link></div></div>;
  }
}

export function SignInPage({ notice, auth }: { notice?: 'expired' | 'failed' | 'deleted'; auth: Auth }) {
  const { t, lang, viewOnly } = useI18n();
  const { path, query } = useRoute();
  const invite = query.get('invite');
  const go = () => {
    const base = path === '/account/callback' || query.get('deleted') ? '/account' : safeReturn(path) + (invite ? `?invite=${encodeURIComponent(invite)}` : '');
    // a shared /account?lang=fr link keeps its view language through sign-in (a hint only: the saved preference is never rewritten); the hint is one of the four allowlisted ids
    void auth.startLogin(viewOnly ? withLocaleHint(base, viewOnly) : base, lang);
  };
  const check = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
  return (
    <div className="kx-split">
      <aside className="kx-stage" aria-label="Kiorly Passport">
        <span className="kx-orb o1" aria-hidden="true" /><span className="kx-orb o2" aria-hidden="true" /><span className="kx-orb o3" aria-hidden="true" />
        <span className="kx-stage-logo" dir="ltr"><KiorlyLogo product="core" size={42} theme="dark" title="Kiorly Passport" /></span>
        <div className="kx-stage-copy">
          <p className="kx-stage-title">{t('signin.stage.title')}</p>
          <ul>{(['p1', 'p2', 'p3'] as const).map((k) => <li key={k}><i aria-hidden="true">{check}</i><span>{t(`signin.stage.${k}` as TKey)}</span></li>)}</ul>
        </div>
        <p className="kx-stage-note">{t('signin.stage.note')}</p>
      </aside>
      <div className="kx-split-main">
        <header className="topbar"><span className="brand-link kx-brand-narrow"><Brand /></span><Toolbar /></header>
        <main id="main" className="signin" tabIndex={-1}>
          <LanguageNotices />
          {notice === 'deleted' ? <Alert kind="success"><strong>{t('signin.deleted.title')}</strong> {t('signin.deleted.body')}</Alert> : null}
          {notice === 'expired' ? <Alert kind="warning">{t('signin.expired')}</Alert> : null}
          {notice === 'failed' ? <Alert kind="error">{t('signin.failed')}</Alert> : null}
          <div className="card hero-card">
            <div className="hero">
              <span aria-hidden="true"><PulseLine size={24} label="" /></span>
              <h1>{t('signin.title')}</h1>
              <p className="lead">{t('signin.lead')}</p>
              <Button onClick={go}>{t('signin.cta')}</Button>
              <p className="secure"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></svg>{t('signin.secure')}</p>
            </div>
          </div>
        </main>
        <footer className="foot"><span>{t('app.devNote')}</span></footer>
      </div>
    </div>
  );
}

function Callback({ auth }: { auth: Auth }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    auth.handleCallback(window.location.search).then((r) => { if (live) navigate(safeReturn(r.returnTo), true); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [auth]);
  if (failed) return <SignInPage auth={auth} notice="failed" />;
  return <main id="main" className="signin"><Loading label={t('signin.working')} /></main>;
}

export function App({ auth, api, cfg }: { auth: Auth; api: Api; cfg: AuthConfig }) {
  const { path, query } = useRoute();
  const [signedIn, setSignedIn] = useState(() => auth.hasSession());
  const [notice, setNotice] = useState<'expired' | undefined>();
  const onAuthError = useCallback(() => { auth.clear(); setNotice('expired'); setSignedIn(false); }, [auth]);
  useEffect(() => { if (path !== '/account/callback') setSignedIn(auth.hasSession()); }, [path, auth]);
  if (path === '/account/callback') return <Callback auth={auth} />;
  if (!signedIn) return <SignInPage auth={auth} notice={query.get('deleted') ? 'deleted' : notice} />;
  return (
    <ToastProvider>
      <AppProvider api={api} auth={auth} cfg={cfg} onAuthError={onAuthError}>
        <Shell><Routes /></Shell>
      </AppProvider>
    </ToastProvider>
  );
}
