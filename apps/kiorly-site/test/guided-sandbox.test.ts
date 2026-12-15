import { describe, expect, it } from 'vitest';
import { TASK_IDS, TASK_JOIN, choose, start, view } from '../src/guided';
import {
  CONVERSION_ALLOWLIST,
  DEMO_PERSONA_IDS,
  DEMO_PERSONAS,
  SANDBOX_FLAGS,
  SANDBOX_MAX_RESETS,
  SANDBOX_MAX_STEPS,
  SANDBOX_TTL_MS,
  SANDBOX_VERSION,
  applySectorState,
  assertSandboxGuards,
  canChargeRealPayment,
  canDispatchExternalDelivery,
  canReset,
  canUseStep,
  cleanupExpired,
  conversionConfig,
  conversionQuery,
  createTenant,
  filterConversionPayload,
  isExpired,
  personaAllowedForSector,
  personaById,
  remainingQuota,
  resetSector,
  resetTenant,
  restoreTenant,
  serializeTenant,
  stateFor,
  switchPersona,
} from '../src/guided-sandbox';
import { guidedBody } from '../src/guided-page';
import { renderGuided, renderSandboxChrome } from '../src/guided-ui';

const NOW = new Date('2026-12-15T04:47:00.000Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);

describe('V4-P1-CONV sandbox tenant (pure)', () => {
  it('mints an isolated synthetic tenant with hard-off delivery and payment flags', () => {
    const a = createTenant(NOW, () => 0.11);
    const b = createTenant(NOW, () => 0.22);
    expect(a.id).toMatch(/^SYN-TENANT-/);
    expect(a.id).not.toBe(b.id);
    expect(a.v).toBe(SANDBOX_VERSION);
    expect(a.flags).toEqual(SANDBOX_FLAGS);
    expect(a.flags.externalDeliveryEnabled).toBe(false);
    expect(a.flags.realPaymentsEnabled).toBe(false);
    expect(canDispatchExternalDelivery(a)).toBe(false);
    expect(canChargeRealPayment(a)).toBe(false);
    expect(assertSandboxGuards({ externalDeliveryEnabled: true })).toBe(false);
    expect(assertSandboxGuards(SANDBOX_FLAGS)).toBe(true);
  });

  it('resumes sector picks from serialize/restore and discards after TTL', () => {
    let t = createTenant(NOW);
    t = applySectorState(t, choose(start('clinic'), 'go'), NOW)!;
    t = applySectorState(t, choose(stateFor(t, 'clinic'), 'go'), NOW)!;
    const raw = serializeTenant(t);
    const back = restoreTenant(raw, later(60_000))!;
    expect(back.id).toBe(t.id);
    expect(stateFor(back, 'clinic').picks).toEqual(['go', 'go']);
    expect(view(stateFor(back, 'dental')).rows).toEqual([]);
    expect(restoreTenant(raw, later(SANDBOX_TTL_MS + 1))).toBeNull();
    expect(cleanupExpired(t, later(SANDBOX_TTL_MS + 1))).toBeNull();
    expect(isExpired(t, later(SANDBOX_TTL_MS + 1))).toBe(true);
  });

  it('refuses damaged, wrong-version, or non-synthetic stored tenants', () => {
    expect(restoreTenant(null, NOW)).toBeNull();
    expect(restoreTenant('{', NOW)).toBeNull();
    expect(restoreTenant(JSON.stringify({ v: 99, id: 'SYN-TENANT-x', createdAt: NOW.getTime(), updatedAt: NOW.getTime(), personaId: 'owner', sectors: {}, quota: { stepsUsed: 0, resetsUsed: 0 }, flags: SANDBOX_FLAGS }), NOW)).toBeNull();
    expect(restoreTenant(JSON.stringify({ v: 1, id: 'REAL-TENANT-1', createdAt: NOW.getTime(), updatedAt: NOW.getTime(), personaId: 'owner', sectors: {}, quota: { stepsUsed: 0, resetsUsed: 0 }, flags: SANDBOX_FLAGS }), NOW)).toBeNull();
    expect(restoreTenant(JSON.stringify({ ...createTenant(NOW), flags: { externalDeliveryEnabled: true, realPaymentsEnabled: false } }), NOW)).toBeNull();
  });

  it('never leaks picks across sectors when restoring', () => {
    let t = createTenant(NOW);
    const clinic = ['go', 'go', 'go', 'split', 'go'].reduce((s, p) => choose(s, p), start('clinic'));
    t = applySectorState(t, clinic, NOW)!;
    t = applySectorState(t, choose(start('dental'), '16'), NOW)!;
    expect(stateFor(t, 'clinic').picks).toEqual(clinic.picks);
    expect(stateFor(t, 'dental').picks).toEqual(['16']);
    expect(stateFor(t, 'pharmacy').picks).toEqual([]);
    const raw = serializeTenant(t);
    const poisoned = JSON.parse(raw) as ReturnType<typeof createTenant> & { sectors: Record<string, string[]> };
    poisoned.sectors.dental = clinic.picks;
    const clean = restoreTenant(JSON.stringify(poisoned), NOW)!;
    expect(stateFor(clean, 'dental').picks).toEqual([]);
  });
});

describe('V4-P1-CONV demo personas', () => {
  it('lists only demo personas and refuses unknown role switches', () => {
    expect(DEMO_PERSONA_IDS).toEqual(DEMO_PERSONAS.map((p) => p.id));
    const t = createTenant(NOW);
    expect(switchPersona(t, 'admin', NOW)).toBeNull();
    expect(switchPersona(t, 'founder', NOW)).toBeNull();
    expect(switchPersona(t, '', NOW)).toBeNull();
    const next = switchPersona(t, 'pharmacist', NOW)!;
    expect(next.personaId).toBe('pharmacist');
    expect(personaById('pharmacist')!.label.en).toMatch(/Demo pharmacist/);
    expect(personaAllowedForSector('pharmacist', 'pharmacy')).toBe(true);
    expect(personaAllowedForSector('pharmacist', 'clinic')).toBe(false);
    expect(personaAllowedForSector('owner', 'lab')).toBe(true);
  });

  it('persona switch after expiry is refused', () => {
    const t = createTenant(NOW);
    expect(switchPersona(t, 'nurse', later(SANDBOX_TTL_MS + 1))).toBeNull();
  });
});

describe('V4-P1-CONV quotas and reset hooks', () => {
  it('counts steps on forward picks and blocks when the step quota is exhausted', () => {
    let t = createTenant(NOW);
    t = applySectorState(t, choose(start('clinic'), 'go'), NOW)!;
    expect(t.quota.stepsUsed).toBe(1);
    expect(remainingQuota(t).steps).toBe(SANDBOX_MAX_STEPS - 1);
    t = { ...t, quota: { stepsUsed: SANDBOX_MAX_STEPS, resetsUsed: 0 }, sectors: {} };
    expect(canUseStep(t).ok).toBe(false);
    expect(remainingQuota(t).steps).toBe(0);
    expect(applySectorState(t, choose(start('clinic'), 'go'), NOW)).toBeNull();
  });

  it('resetSector and resetTenant consume reset quota and clear synthetic picks', () => {
    let t = applySectorState(createTenant(NOW), choose(start('lab'), 'barcode'), NOW)!;
    expect(stateFor(t, 'lab').picks).toEqual(['barcode']);
    t = resetSector(t, 'lab', NOW)!;
    expect(stateFor(t, 'lab').picks).toEqual([]);
    expect(t.quota.resetsUsed).toBe(1);
    t = applySectorState(t, choose(start('clinic'), 'go'), NOW)!;
    t = resetTenant(t, NOW)!;
    expect(t.sectors).toEqual({});
    expect(t.quota.resetsUsed).toBe(2);
    t = { ...t, quota: { stepsUsed: 0, resetsUsed: SANDBOX_MAX_RESETS } };
    expect(canReset(t).ok).toBe(false);
    expect(resetSector(t, 'clinic', NOW)).toBeNull();
    expect(resetTenant(t, NOW)).toBeNull();
  });
});

describe('V4-P1-CONV conversion allowlist', () => {
  it('copies only module/type/product and rejects people or transactions', () => {
    expect(CONVERSION_ALLOWLIST).toEqual(['module', 'type', 'product']);
    for (const id of TASK_IDS) {
      const c = conversionConfig(id);
      expect(c).toEqual(TASK_JOIN[id]);
      expect(Object.keys(c).sort()).toEqual(['module', 'product', 'type']);
      expect(conversionQuery(id)).toBe(`module=${c.module}&type=${encodeURIComponent(c.type)}&product=${c.product}`);
    }
    expect(filterConversionPayload({ module: 'CLINIC', type: 'CLINIC', product: 'clinic', patient: 'Fictitious patient A', receiptId: 'SYN-RCPT-5001', amount: 500 })).toEqual({
      module: 'CLINIC', type: 'CLINIC', product: 'clinic',
    });
    expect(filterConversionPayload({ module: 'CLINIC', type: 'CLINIC', product: 'clinic', tenantId: 'SYN-TENANT-x', personaId: 'owner' })).toEqual({
      module: 'CLINIC', type: 'CLINIC', product: 'clinic',
    });
    // stripDisallowed: unknown product combo refused
    expect(filterConversionPayload({ module: 'CLINIC', type: 'CLINIC', product: 'pharmacy' })).toBeNull();
    expect(filterConversionPayload({ patient: 'A', receiptId: 'SYN-RCPT-5001' })).toBeNull();
    expect(filterConversionPayload({ module: 'CLINIC', type: 'CLINIC' })).toBeNull();
  });

  it('done CTA href uses allowlisted query only', () => {
    const html = renderGuided({ task: 'clinic', picks: ['go', 'go', 'go', 'cash', 'go'] }, 'en');
    expect(html).toContain('data-conversion-allowlist="module,type,product"');
    const href = html.match(/href="(\/en\/request-demo\/\?[^"]+)"/)?.[1] ?? '';
    expect(href).toBe('/en/request-demo/?module=CLINIC&amp;type=CLINIC&amp;product=clinic');
    expect(href).not.toMatch(/patient=|receipt=|SYN-RCPT|SYN-TENANT|amount=|persona=/i);
  });
});

describe('V4-P1-CONV page chrome', () => {
  it('embeds sandbox root and guard copy in both languages', () => {
    for (const l of ['ar', 'en'] as const) {
      const h = guidedBody(l);
      expect(h).toContain('data-sandbox-root');
      expect(h).toMatch(/External delivery is disabled|التوصيل الخارجي معطّل/);
      expect(h).toMatch(/Real payments are disabled|الدفع الحقيقي معطّل/);
    }
  });

  it('renders tenant id, persona select, and hard-off data attributes', () => {
    const t = createTenant(NOW, () => 0.5);
    const html = renderSandboxChrome(t, 'en');
    expect(html).toContain(t.id);
    expect(html).toContain('data-external-delivery="0"');
    expect(html).toContain('data-real-payments="0"');
    expect(html).toContain('data-persona');
    expect(html).toContain('data-wipe-sandbox');
    for (const id of DEMO_PERSONA_IDS) expect(html).toContain(`value="${id}"`);
  });
});
