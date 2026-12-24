import "./western-digits"; // Western digits 0-9 by default in Arabic (founder decision 28 Nov 2026)
import { createRoot } from 'react-dom/client';
import '@kiorly/ui-components/styles.css';
import './styles.css';
import { App } from './App';
import { Auth, type AuthConfig } from './auth';
import { createApi } from './api';
import { I18nProvider } from './i18n';
import { supportFromSelectable } from '@kiorly/locale';

const raw = document.getElementById('kx-config')?.textContent;
const cfg: AuthConfig = raw ? JSON.parse(raw) : { issuer: window.location.origin, clientId: 'kiorly-passport-web' };
const auth = new Auth(cfg);
const api = createApi(cfg.issuer, auth);

createRoot(document.getElementById('root')!).render(
  <I18nProvider support={supportFromSelectable(cfg.i18n?.selectable)}><App auth={auth} api={api} cfg={cfg} /></I18nProvider>,
);
