import { useApp } from '../app-context';
import { useI18n } from '../i18n';
import { ApiError } from '../api';
import { Alert, Async, Badge, Card, Empty, useAsync } from '../ui';

export function OpsIdpPage() {
  const { api } = useApp();
  const { t, err } = useI18n();
  const state = useAsync(async () => {
    const [health, summary, modes] = await Promise.all([api.idpHealth(), api.idpSummary(), api.idpModes()]);
    return { health, summary, modes };
  }, [api]);

  if (state.error && state.data === undefined) {
    const a = state.error as ApiError;
    const code = a instanceof ApiError ? a.code : undefined;
    const status = a instanceof ApiError ? a.status : undefined;
    return <Alert kind="error">{err(code, status)}</Alert>;
  }

  return (
    <div className="stack">
      <Card title={t('idp.title')}>
        <p className="lead">{t('idp.lead')}</p>
        <p className="hint">{t('idp.gateNote')}</p>
      </Card>
      <Async state={state}>
        {(data) => (
          <>
            <Card title={t('idp.health')}>
              <p><Badge kind="success">{t('idp.ok')}</Badge> <span className="hint" dir="ltr">{data.health.evidence}</span></p>
            </Card>
            <Card title={t('idp.summary')}>
              <ul className="list">
                <li>{t('idp.modeDefault')}: <strong dir="ltr">{String(data.summary.operatingMode)}</strong></li>
                <li>{t('idp.realUserGate')}: <strong dir="ltr">{String(data.health.realUserMigrationGate)}</strong></li>
              </ul>
            </Card>
            <Card title={t('idp.modes')}>
              <p><span dir="ltr">{data.modes.scope?.key ?? '—'}</span> — <Badge kind="neutral">{String(data.modes.mode)}</Badge></p>
              {!data.modes.mode ? <Empty>{t('idp.modesNone')}</Empty> : null}
            </Card>
          </>
        )}
      </Async>
    </div>
  );
}