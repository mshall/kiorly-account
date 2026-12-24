import { useMemo, type ReactNode } from 'react';
import { GuideViewer, type GuideViewerLabels } from '@kiorly/ui-components/guides';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { ACCOUNT_GUIDES, guideLocaleOf } from '../help/guides';

/** Help: step-by-step guides for the signed-in account holder (every guide is for every account holder, so no persona filter). */
export function HelpPage() {
  const { t, lang } = useI18n();
  const labels = useMemo<GuideViewerLabels>(() => ({
    search: t('help.search'), draft: t('help.unreviewed'), fallback: t('help.fallback'), needsFeature: t('help.needsFeature'), open: t('help.open'),
    results: (n) => t('help.count', { n }), appliesWhen: t('help.appliesWhen'), empty: t('help.empty'),
  }), [t]);
  return (
    <>
      <h1>{t('nav.help')}</h1>
      <p className="lead">{t('help.lead')}</p>
      <GuideViewer
        guides={ACCOUNT_GUIDES}
        locale={guideLocaleOf(lang)}
        labels={labels}
        allowedPersonas={null}
        renderLink={(href: string, children: ReactNode) => <Link to={href}>{children}</Link>}
        headingLevel={2}
      />
    </>
  );
}
