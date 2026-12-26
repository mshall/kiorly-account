import { useState } from 'react';
import { useApp } from '../app-context';
import { useI18n } from '../i18n';
import { ApiError, type PhoneChangeStarted } from '../api';
import { Alert, Button, Card, Field, Ltr, useAction } from '../ui';
import { Link } from '../router';
import { E164, normPhone } from '../util';

type Stage = { kind: 'form' } | { kind: 'code'; started: PhoneChangeStarted; phone: string } | { kind: 'done'; phone: string };

/**
 * Self-service change of the sign-in phone number (flag account.phone_change, default on).
 * 1. The new number is typed; the API asks for a fresh second factor on the CURRENT identity (the step-up dialog opens and the call is retried), or sends a code to the
 *    current number when there is no second factor.
 * 2. A code goes to the NEW number; both codes are entered here. Nothing moves until the server verifies them.
 * 3. A number that already belongs to an account is refused without saying whose; the person is pointed to Linked accounts.
 * This page never offers a way around the second factor: recovery stays on its documented path.
 */
export function PhonePage() {
  const { api, account, meta, reloadAccount, withStepUp } = useApp();
  const { t, err } = useI18n();
  const { busy, run } = useAction();
  const [stage, setStage] = useState<Stage>({ kind: 'form' });
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState(''); const [current, setCurrent] = useState('');
  const [msg, setMsg] = useState(''); const [taken, setTaken] = useState(false);

  const fail = (e: unknown) => { const a = e as ApiError; setTaken(a.code === 'phone_unavailable'); setMsg(err(a.code, a.status)); };

  if (meta?.phone_change === false) return <><h1>{t('phone.title')}</h1><Alert kind="warning">{t('phone.off')}</Alert></>;

  const start = async () => {
    const p = normPhone(phone);
    setMsg(''); setTaken(false);
    if (!E164.test(p)) { setMsg(err('invalid_phone')); return; }
    await run(async () => {
      try { return await withStepUp(() => api.startPhoneChange(p)); } catch (e) { fail(e); throw new ApiError(0, 'cancelled'); }
    }, (started) => { setCode(''); setCurrent(''); setStage({ kind: 'code', started, phone: p }); });
  };
  const verify = async () => {
    if (stage.kind !== 'code') return;
    setMsg(''); setTaken(false);
    const { started } = stage;
    await run(async () => {
      try { return await withStepUp(() => api.verifyPhoneChange(started.change_id, { code: code.trim(), ...(started.current_code_required ? { current_code: current.trim() } : {}) })); }
      catch (e) { fail(e); throw new ApiError(0, 'cancelled'); }
    }, (r) => { setStage({ kind: 'done', phone: r.phone_masked }); void reloadAccount(); });
  };
  const cancel = async () => {
    if (stage.kind !== 'code') return;
    const id = stage.started.change_id;
    await run(() => api.cancelPhoneChange(id).catch(() => undefined), () => { setStage({ kind: 'form' }); setMsg(''); setTaken(false); setCode(''); setCurrent(''); });
  };

  if (stage.kind === 'done') {
    return (
      <>
        <h1>{t('phone.title')}</h1>
        <Card title={t('phone.done', { phone: stage.phone })}>
          <Alert kind="success">{t('phone.doneBody')}</Alert>
          <p><Link to="/account" className="btn btn-primary">{t('phone.back')}</Link></p>
        </Card>
      </>
    );
  }

  return (
    <>
      <h1>{t('phone.title')}</h1>
      <Card title={t('phone.title')} lead={t('phone.lead')} id="phone-change">
        <dl className="rows"><div><dt>{t('phone.current')}</dt><dd><Ltr>{account.phone ?? '-'}</Ltr></dd></div></dl>
        {msg ? (
          <Alert kind="error">
            {msg}
            {taken ? <> {t('phone.taken')} <Link to="/account/linked">{t('phone.takenLink')}</Link></> : null}
          </Alert>
        ) : null}
        {stage.kind === 'form' ? (
          <form onSubmit={(e) => { e.preventDefault(); void start(); }} noValidate>
            <ol className="steps">
              <li>{t('phone.how1')}</li>
              <li>{t('phone.how2')}</li>
              <li>{t('phone.how3')}</li>
            </ol>
            <Field label={t('phone.new')} hint={t('phone.newHint')}>{(p) => <input {...p} name="new-phone" className="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="off" placeholder="+201000000002" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
            <Button type="submit" busy={busy} disabled={!phone.trim()}>{t('phone.send')}</Button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void verify(); }}>
            <p>{t('phone.sentNew', { phone: stage.phone })}</p>
            {stage.started.current_code_required ? <p>{t('phone.sentCurrent')}</p> : null}
            <p className="hint"><a href={`/dev/inbox?to=${encodeURIComponent(stage.phone)}`} target="_blank" rel="noreferrer">{t('phone.devInbox')}</a></p>
            {stage.started.current_code_required ? (
              <Field label={t('phone.codeCurrent')}>{(p) => <input {...p} name="current-code" className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={current} onChange={(e) => setCurrent(e.target.value)} data-autofocus />}</Field>
            ) : null}
            <Field label={t('phone.codeNew')}>{(p) => <input {...p} name="new-code" className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={(e) => setCode(e.target.value)} data-autofocus={stage.started.current_code_required ? undefined : true} />}</Field>
            <div className="btn-row">
              <Button type="submit" busy={busy} disabled={!code.trim() || (stage.started.current_code_required && !current.trim())}>{t('phone.confirm')}</Button>
              <Button variant="ghost" onClick={() => void cancel()} disabled={busy}>{t('phone.cancel')}</Button>
            </div>
          </form>
        )}
        <p className="hint">{t('phone.recovery')}</p>
      </Card>
    </>
  );
}
