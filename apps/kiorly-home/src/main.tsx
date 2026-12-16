import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initialLang } from './i18n';
import './styles.css';

// Direction before the first paint: set only after render, an Arabic first visit painted left to right and then jumped (CLS 0.9).
// Here rather than in index.html so the inline script, whose hash is in the CSP, stays unchanged.
const lang = initialLang();
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; // ar is the only right-to-left language

createRoot(document.getElementById('root')!).render(<App />);
