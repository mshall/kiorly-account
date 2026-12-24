// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp } from './harness';
import { HelpPage } from '../src/pages/Help';
import { ACCOUNT_GUIDES, buildAccountGuides, withDeepLink, withStepConditions } from '../src/help/guides';
import { DICTS } from '../src/i18n';

describe('bundled account guides', () => {
  it('bundles every account-holder guide in all four languages', () => {
    expect(ACCOUNT_GUIDES.length).toBeGreaterThan(0);
    expect(ACCOUNT_GUIDES.length).toBe(9);
    for (const g of ACCOUNT_GUIDES) expect(Object.keys(g.locales).sort(), g.guideId).toEqual(['ar', 'en', 'es', 'fr']);
  });
  it('gives every guide an in-app deep link inside the account area', () => {
    for (const g of ACCOUNT_GUIDES) expect(g.deepLink, g.guideId).toMatch(/^\/account(\/[a-z-]+)*$/);
  });
  it('withDeepLink adds the first account route once and never overrides a declared link', () => {
    const md = '---\nguideId: x\nlocale: en\n---\n\nOpen `/account/security` or `/account/orgs`';
    expect(withDeepLink(md)).toContain('guideId: x\ndeepLink: /account/security\nlocale: en');
    expect(withDeepLink(withDeepLink(md))).toBe(withDeepLink(md));
    const declared = '---\nguideId: x\ndeepLink: /account/orgs\n---\n`/account/security`';
    expect(withDeepLink(declared)).toBe(declared);
    expect(withDeepLink('---\nguideId: x\n---\n`/elsewhere`')).toBe('---\nguideId: x\n---\n`/elsewhere`');
  });
  it('turns the localized step condition note into the viewer condition marker', () => {
    expect(withStepConditions('1. Open **Security**.\n2. Select **Add**. _(If your device supports passkeys)_\n')).toBe('1. Open **Security**.\n2. Select **Add**. _(applies when: If your device supports passkeys)_\n');
    expect(withStepConditions('2. Do it. _(applies when: x)_')).toBe('2. Do it. _(applies when: x)_');
    expect(withStepConditions('Plain _(note)_ line')).toBe('Plain _(note)_ line');
    const steps = ACCOUNT_GUIDES.find((g) => g.guideId === 'acc-passkey')!.locales.en!.steps;
    expect(steps.some((s) => s.when === 'If your device supports passkeys')).toBe(true);
    expect(steps.every((s) => !s.text.includes('_('))).toBe(true);
    for (const g of ACCOUNT_GUIDES) for (const b of Object.values(g.locales)) for (const s of b!.steps) expect(s.text, `${g.guideId} ${s.id}`).not.toMatch(/_\(/);
  });
  it('drops non-article text instead of failing', () => { expect(buildAccountGuides(['# just a readme', ''])).toEqual([]); });
  it('has a Help label and the viewer labels in every language', () => {
    for (const k of ['nav.help', 'help.lead', 'help.search', 'help.unreviewed', 'help.fallback', 'help.needsFeature', 'help.open', 'help.count', 'help.appliesWhen', 'help.empty']) {
      for (const l of ['en', 'ar', 'fr', 'es'] as const) expect((DICTS[l] as Record<string, string>)[k], `${l}:${k}`).toBeTruthy();
    }
  });
});

describe('Help page', () => {
  it('lists the guides, filters by search and renders the deep link as an in-app link (English)', async () => {
    renderApp(<HelpPage />, { lang: 'en', path: '/account/help' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByText('Guides: 9')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search guides' }), 'passkey');
    expect(screen.getByText('Guides: 1')).toBeInTheDocument();
    const summary = screen.getAllByText(/passkey/i).find((e) => e.tagName === 'SUMMARY')!;
    await userEvent.click(summary);
    const link = within(summary.closest('details') as HTMLElement).getByRole('link', { name: 'Open this screen' });
    expect(link).toHaveAttribute('href', '/account/security');
    await userEvent.click(link);
    expect(window.location.pathname).toBe('/account/security'); // client-side navigation through the app router
  });
  it('shows the empty message when nothing matches', async () => {
    renderApp(<HelpPage />, { lang: 'en', path: '/account/help' });
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search guides' }), 'zzzzqqq');
    expect(screen.getByText('No guides match your search.')).toBeInTheDocument();
  });
  it('renders Arabic guides right-to-left with Arabic labels', async () => {
    const { container } = renderApp(<HelpPage />, { lang: 'ar', path: '/account/help' });
    expect(await screen.findByRole('heading', { level: 1, name: 'المساعدة' })).toBeInTheDocument();
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
  });
});
