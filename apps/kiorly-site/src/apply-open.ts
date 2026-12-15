/** Switches the one enrollment block from its `closed` state to `open` only when the platform's public flags say the applicant portal is on. Any failure keeps `closed`. */
export async function mountApply(box: HTMLElement, o: { endpoint: string; flag: string; legacyFlag?: string; fetchImpl?: typeof fetch }): Promise<boolean> {
  try {
    const res = await (o.fetchImpl ?? fetch)(o.endpoint, { headers: { accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return false;
    const body = (await res.json()) as { flags?: Record<string, { enabled?: boolean }> };
    const f = body.flags?.[o.flag] ?? (o.legacyFlag ? body.flags?.[o.legacyFlag] : undefined);
    if (f?.enabled !== true) return false;
  } catch { return false; }
  box.querySelector<HTMLElement>('[data-apply-open]')!.hidden = false;
  box.querySelector<HTMLElement>('[data-apply-closed]')!.hidden = true;
  box.dataset.enrollment = 'open';
  return true;
}
