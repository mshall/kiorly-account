import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AUTONYMS, dirOfLang, type Lang } from '@kiorly/locale';
import { useI18n } from './i18n';

/**
 * The shared language menu (DESIGN_RULES section 5): a button that shows the current autonym, a group of options named "Language", each option in its
 * own language and direction, in the fixed order العربية, English, Français, Español (only the languages whose flag is ON). No flags, no icon-only
 * trigger. Enter, Space or Arrow opens; arrows, Home and End move; Esc closes and returns focus to the trigger; Tab leaves.
 * Choosing only changes the language state: it never navigates, reloads, resends a code, replays a write or renews a consent, so the route, the
 * query and any draft stay exactly as they were.
 */
export function LanguageMenu() {
  const { lang, selectable, setLang, t, announcement } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null); const trigger = useRef<HTMLButtonElement>(null); const items = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const idx = Math.max(0, selectable.indexOf(lang));
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => items.current[idx]?.focus());
    const down = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', down);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('pointerdown', down); };
  }, [open, idx]);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.current?.focus(); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    const at = Math.max(0, items.current.findIndex((el) => el === document.activeElement)); const n = selectable.length;
    const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % n : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next >= 0) { e.preventDefault(); items.current[next]?.focus(); }
  };
  const choose = (l: Lang) => { setLang(l); setOpen(false); trigger.current?.focus(); };
  return (
    <div className="lm" ref={root} data-testid="lang-menu-root">
      <button ref={trigger} type="button" className="btn btn-ghost lm-btn" data-testid="lang-menu" aria-haspopup="true" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-label={t('lang.current', { name: AUTONYMS[lang] })} onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>
        <span lang={lang} dir={dirOfLang(lang)}>{AUTONYMS[lang]}</span>
      </button>
      {open ? (
        <div id={listId} role="radiogroup" aria-label={t('app.language')} className="lm-list" onKeyDown={onKey}>
          {selectable.map((l, i) => (
            <button key={l} ref={(el) => { items.current[i] = el; }} type="button" role="radio" aria-checked={lang === l} lang={l} dir={dirOfLang(l)} tabIndex={lang === l ? 0 : -1} data-testid={`lang-${l}`}
              className="lm-item" onClick={() => choose(l)}>
              <span>{AUTONYMS[l]}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ opacity: lang === l ? 1 : 0 }}><path d="M5 12l5 5L19 7" /></svg>
            </button>
          ))}
        </div>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite" data-testid="lang-announce">{announcement}</span>
    </div>
  );
}

/** Where a shared link or a guest choice differs from the saved account language, said calmly and once. Both buttons are explicit user actions. */
export function LanguageNotices() {
  const { t, lang, viewOnly, conflict, settleConflict } = useI18n();
  if (conflict) {
    return (
      <div className="alert alert-info" role="status" data-testid="lang-conflict">
        <strong>{t('lang.conflictTitle', { guest: AUTONYMS[conflict.guest] })}</strong>{' '}
        {t('lang.conflictBody', { account: AUTONYMS[conflict.account], guest: AUTONYMS[conflict.guest] })}{' '}
        <button type="button" className="btn btn-ghost" onClick={() => settleConflict('guest')}>{t('lang.conflictKeep', { guest: AUTONYMS[conflict.guest] })}</button>{' '}
        <button type="button" className="btn btn-ghost" onClick={() => settleConflict('account')}>{t('lang.conflictAccount')}</button>
      </div>
    );
  }
  if (viewOnly && viewOnly === lang) return <p className="alert alert-info" role="status" data-testid="lang-viewonly">{t('lang.viewOnly', { name: AUTONYMS[viewOnly] })}</p>;
  return null;
}
