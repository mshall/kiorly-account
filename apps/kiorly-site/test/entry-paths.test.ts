// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { mountDemoForm } from '../src/demo-inquiry';

afterEach(() => { document.body.innerHTML = ''; sessionStorage.clear(); });

describe('callback form: dedupe and retry', () => {
  const setup = (responses: Array<{ status: number; body?: unknown } | 'throw'>) => {
    const root = document.createElement('div'); document.body.append(root); const keys: string[] = []; let n = 0;
    (globalThis as { fetch: unknown }).fetch = async (_u: string, i: RequestInit) => { keys.push((i.headers as Record<string, string>)['Idempotency-Key']!); const r = responses[n++]!; if (r === 'throw') throw new Error('offline'); return new Response(JSON.stringify(r.body ?? {}), { status: r.status }); };
    mountDemoForm(root, { lang: 'en', env: 'test', endpoint: 'https://api.example/leads', providerType: 'CLINIC', module: 'CLINIC' });
    const fill = () => { (root.querySelector('[name=contactName]') as HTMLInputElement).value = 'Test Person'; (root.querySelector('[name=phone]') as HTMLInputElement).value = '01012345678'; (root.querySelector('[name=consent]') as HTMLInputElement).checked = true; };
    const submit = async () => { root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true })); await new Promise((r) => setTimeout(r, 20)); };
    return { root, keys, fill, submit };
  };
  it('a failed send shows Try again and the retry reuses the same idempotency key', async () => {
    const t = setup(['throw', { status: 201, body: { reference: 'KL-1' } }]); t.fill(); await t.submit();
    const retry = t.root.querySelector('[data-status] button'); expect(retry).not.toBeNull();
    await t.submit(); expect(t.keys[0]).toBe(t.keys[1]); expect(t.root.querySelector('[data-status]')!.textContent).toContain('KL-1');
  });
  it('the same number for the same product within ten minutes is one request', async () => {
    const t = setup([{ status: 201, body: { reference: 'KL-2' } }]); t.fill(); await t.submit(); t.fill(); await t.submit();
    expect(t.keys.length).toBe(1); expect(t.root.querySelector('[data-status]')!.textContent).toContain('KL-2');
  });
});
