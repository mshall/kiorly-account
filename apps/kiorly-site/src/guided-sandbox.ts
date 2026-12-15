/**
 * V4-P1-CONV: prospect sandbox tenant for /try/.
 *
 * Pure helpers (no DOM, no network). Browser glue lives in guided-ui.ts.
 * One isolated, resumable synthetic tenant per prospect; demo personas only;
 * quotas + TTL cleanup/reset; external delivery and real payments hard-off;
 * conversion copies only allowlisted join config (never people or transactions).
 */
import type { L10n } from './config';
import { TASK_JOIN, TASK_IDS, validPicks, type State, type TaskId } from './guided';

const t = <T,>(ar: T, en: T): L10n<T> => ({ ar, en });

export const SANDBOX_STORAGE_KEY = 'kiorly-try-sandbox';
export const SANDBOX_VERSION = 1;
/** Prospect can resume within one day; after that the tenant is discarded. */
export const SANDBOX_TTL_MS = 24 * 60 * 60 * 1000;
/** Soft ceiling so a stuck tab cannot burn endless synthetic steps. */
export const SANDBOX_MAX_STEPS = 48;
export const SANDBOX_MAX_RESETS = 24;

/** Hard-off: /try/ never dispatches couriers or charges a real PSP. */
export const SANDBOX_FLAGS = {
  externalDeliveryEnabled: false,
  realPaymentsEnabled: false,
} as const;

/** Only these fields may leave the sandbox on «request a full trial». */
export const CONVERSION_ALLOWLIST = ['module', 'type', 'product'] as const;
export type ConversionField = (typeof CONVERSION_ALLOWLIST)[number];
export type ConversionConfig = Record<ConversionField, string>;

export type DemoPersonaId =
  | 'reception'
  | 'clinician'
  | 'pharmacist'
  | 'lab_tech'
  | 'imaging'
  | 'nurse'
  | 'owner';

export interface DemoPersona {
  id: DemoPersonaId;
  label: L10n;
  /** Sectors this persona may view; empty = all. */
  sectors: readonly TaskId[] | 'all';
}

/** Fixed demo cast — role switching outside this list is refused. */
export const DEMO_PERSONAS: readonly DemoPersona[] = [
  { id: 'reception', label: t('استقبال تجريبي', 'Demo reception'), sectors: ['clinic', 'dental', 'radiology'] },
  { id: 'clinician', label: t('طبيب تجريبي', 'Demo clinician'), sectors: ['clinic', 'dental'] },
  { id: 'pharmacist', label: t('صيدلي تجريبي', 'Demo pharmacist'), sectors: ['pharmacy'] },
  { id: 'lab_tech', label: t('فني معمل تجريبي', 'Demo lab tech'), sectors: ['lab'] },
  { id: 'imaging', label: t('فني أشعة تجريبي', 'Demo imaging tech'), sectors: ['radiology'] },
  { id: 'nurse', label: t('ممرض/ة تجريبي/ة', 'Demo nurse'), sectors: ['nursing'] },
  { id: 'owner', label: t('صاحب نشاط تجريبي', 'Demo business owner'), sectors: 'all' },
];

export const DEMO_PERSONA_IDS: readonly DemoPersonaId[] = DEMO_PERSONAS.map((p) => p.id);

export interface SandboxQuota {
  stepsUsed: number;
  resetsUsed: number;
}

export interface SandboxTenant {
  v: typeof SANDBOX_VERSION;
  /** Synthetic id, e.g. SYN-TENANT-a1b2c3d4. */
  id: string;
  createdAt: number;
  updatedAt: number;
  personaId: DemoPersonaId;
  /** Picks per sector; only option ids, never people or money records. */
  sectors: Partial<Record<TaskId, string[]>>;
  quota: SandboxQuota;
  flags: typeof SANDBOX_FLAGS;
}

export type QuotaKind = 'steps' | 'resets';

export interface QuotaResult {
  ok: boolean;
  kind?: QuotaKind;
  remaining: { steps: number; resets: number };
}

function mintId(now: number, rand: () => number = Math.random): string {
  const hex = Math.floor(rand() * 0xffffffff).toString(16).padStart(8, '0');
  return `SYN-TENANT-${hex}-${now.toString(36).slice(-4)}`;
}

export function personaById(id: string): DemoPersona | null {
  return DEMO_PERSONAS.find((p) => p.id === id) ?? null;
}

export function personaAllowedForSector(personaId: DemoPersonaId, task: TaskId): boolean {
  const p = personaById(personaId);
  if (!p) return false;
  return p.sectors === 'all' || p.sectors.includes(task);
}

export function createTenant(now: Date, rand?: () => number): SandboxTenant {
  const at = now.getTime();
  return {
    v: SANDBOX_VERSION,
    id: mintId(at, rand),
    createdAt: at,
    updatedAt: at,
    personaId: 'owner',
    sectors: {},
    quota: { stepsUsed: 0, resetsUsed: 0 },
    flags: { ...SANDBOX_FLAGS },
  };
}

export function isExpired(tenant: Pick<SandboxTenant, 'createdAt'>, now: Date): boolean {
  return now.getTime() - tenant.createdAt > SANDBOX_TTL_MS || tenant.createdAt > now.getTime() + 60_000;
}

export function remainingQuota(tenant: SandboxTenant): { steps: number; resets: number } {
  return {
    steps: Math.max(0, SANDBOX_MAX_STEPS - tenant.quota.stepsUsed),
    resets: Math.max(0, SANDBOX_MAX_RESETS - tenant.quota.resetsUsed),
  };
}

export function canUseStep(tenant: SandboxTenant): QuotaResult {
  const remaining = remainingQuota(tenant);
  return remaining.steps > 0 ? { ok: true, remaining } : { ok: false, kind: 'steps', remaining };
}

export function canReset(tenant: SandboxTenant): QuotaResult {
  const remaining = remainingQuota(tenant);
  return remaining.resets > 0 ? { ok: true, remaining } : { ok: false, kind: 'resets', remaining };
}

/** External courier / PSP channels stay off for the whole sandbox life. */
export function canDispatchExternalDelivery(tenant: SandboxTenant = createTenant(new Date())): false {
  void tenant;
  return false;
}

export function canChargeRealPayment(tenant: SandboxTenant = createTenant(new Date())): false {
  void tenant;
  return false;
}

/** Refuse any attempt to flip the hard-off flags (fixture guard). */
export function assertSandboxGuards(flags: { externalDeliveryEnabled?: boolean; realPaymentsEnabled?: boolean }): boolean {
  return flags.externalDeliveryEnabled !== true && flags.realPaymentsEnabled !== true;
}

export function switchPersona(tenant: SandboxTenant, personaId: string, now: Date): SandboxTenant | null {
  if (isExpired(tenant, now)) return null;
  const p = personaById(personaId);
  if (!p) return null;
  if (tenant.personaId === p.id) return tenant;
  return { ...tenant, personaId: p.id, updatedAt: now.getTime(), flags: { ...SANDBOX_FLAGS } };
}

export function stateFor(tenant: SandboxTenant, task: TaskId): State {
  const picks = validPicks(task, tenant.sectors[task] ?? []);
  return { task, picks };
}

export function applySectorState(tenant: SandboxTenant, state: State, now: Date, opts: { countStep?: boolean } = {}): SandboxTenant | null {
  if (isExpired(tenant, now)) return null;
  if (!TASK_IDS.includes(state.task)) return null;
  const picks = validPicks(state.task, state.picks);
  const prev = tenant.sectors[state.task] ?? [];
  const grew = picks.length > prev.length;
  if (grew && opts.countStep !== false) {
    const q = canUseStep(tenant);
    if (!q.ok) return null;
  }
  const sectors = { ...tenant.sectors, [state.task]: picks };
  const stepsUsed = grew && opts.countStep !== false ? tenant.quota.stepsUsed + (picks.length - prev.length) : tenant.quota.stepsUsed;
  return {
    ...tenant,
    sectors,
    quota: { ...tenant.quota, stepsUsed },
    updatedAt: now.getTime(),
    flags: { ...SANDBOX_FLAGS },
  };
}

/** Clear one sector's synthetic picks; counts against reset quota. */
export function resetSector(tenant: SandboxTenant, task: TaskId, now: Date): SandboxTenant | null {
  if (isExpired(tenant, now)) return null;
  if (!canReset(tenant).ok) return null;
  const sectors = { ...tenant.sectors };
  delete sectors[task];
  return {
    ...tenant,
    sectors,
    quota: { ...tenant.quota, resetsUsed: tenant.quota.resetsUsed + 1 },
    updatedAt: now.getTime(),
    flags: { ...SANDBOX_FLAGS },
  };
}

/** Wipe all sector fixtures; keep the same tenant id until TTL. */
export function resetTenant(tenant: SandboxTenant, now: Date): SandboxTenant | null {
  if (isExpired(tenant, now)) return null;
  if (!canReset(tenant).ok) return null;
  return {
    ...tenant,
    sectors: {},
    quota: { ...tenant.quota, resetsUsed: tenant.quota.resetsUsed + 1 },
    updatedAt: now.getTime(),
    flags: { ...SANDBOX_FLAGS },
  };
}

/** TTL cleanup hook: expired → null (caller removes storage). */
export function cleanupExpired(tenant: SandboxTenant | null, now: Date): SandboxTenant | null {
  if (!tenant) return null;
  return isExpired(tenant, now) ? null : tenant;
}

export function serializeTenant(tenant: SandboxTenant): string {
  return JSON.stringify({
    v: SANDBOX_VERSION,
    id: tenant.id,
    createdAt: tenant.createdAt,
    updatedAt: tenant.updatedAt,
    personaId: tenant.personaId,
    sectors: tenant.sectors,
    quota: tenant.quota,
    flags: { ...SANDBOX_FLAGS },
  });
}

/** Restore a tenant from storage, or null when absent / damaged / expired / wrong version. */
export function restoreTenant(raw: string | null, now: Date): SandboxTenant | null {
  if (!raw) return null;
  let j: Partial<SandboxTenant>;
  try { j = JSON.parse(raw); } catch { return null; }
  if (!j || j.v !== SANDBOX_VERSION) return null;
  if (typeof j.id !== 'string' || !/^SYN-TENANT-[a-z0-9-]+$/i.test(j.id)) return null;
  if (typeof j.createdAt !== 'number' || typeof j.updatedAt !== 'number') return null;
  if (isExpired({ createdAt: j.createdAt }, now)) return null;
  if (!personaById(String(j.personaId ?? ''))) return null;
  const sectors: Partial<Record<TaskId, string[]>> = {};
  if (j.sectors && typeof j.sectors === 'object') {
    for (const id of TASK_IDS) {
      const picks = (j.sectors as Record<string, unknown>)[id];
      if (Array.isArray(picks)) sectors[id] = validPicks(id, picks.filter((x): x is string => typeof x === 'string'));
    }
  }
  const stepsUsed = Math.max(0, Math.min(SANDBOX_MAX_STEPS, Math.trunc(Number((j.quota as SandboxQuota | undefined)?.stepsUsed) || 0)));
  const resetsUsed = Math.max(0, Math.min(SANDBOX_MAX_RESETS, Math.trunc(Number((j.quota as SandboxQuota | undefined)?.resetsUsed) || 0)));
  if (!assertSandboxGuards(j.flags ?? {})) return null;
  return {
    v: SANDBOX_VERSION,
    id: j.id,
    createdAt: j.createdAt,
    updatedAt: j.updatedAt,
    personaId: j.personaId as DemoPersonaId,
    sectors,
    quota: { stepsUsed, resetsUsed },
    flags: { ...SANDBOX_FLAGS },
  };
}

/** Allowlisted conversion config only — never people, receipts, money, or picks. */
export function conversionConfig(task: TaskId): ConversionConfig {
  const j = TASK_JOIN[task];
  return { module: j.module, type: j.type, product: j.product };
}

export function conversionQuery(task: TaskId): string {
  const c = conversionConfig(task);
  return CONVERSION_ALLOWLIST.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(c[k])}`).join('&');
}

/**
 * Strip anything that is not on the conversion allowlist.
 * Synthetic people, transactions, receipts, persona and tenant ids never pass.
 */
export function filterConversionPayload(input: Record<string, unknown>): ConversionConfig | null {
  const out: Partial<ConversionConfig> = {};
  for (const k of CONVERSION_ALLOWLIST) {
    const v = input[k];
    if (typeof v !== 'string' || !v || v.length > 64) return null;
    out[k] = v;
  }
  const known = Object.values(TASK_JOIN);
  const match = known.find((j) => j.module === out.module && j.type === out.type && j.product === out.product);
  return match ? { module: match.module, type: match.type, product: match.product } : null;
}

export const SANDBOX_UI = {
  tenant: t('مستأجر وهمي', 'Synthetic tenant'),
  persona: t('الدور التجريبي', 'Demo role'),
  resume: t('يُحفظ تقدّمك محليا في هذا المتصفح ليوم واحد، ثم يُمسح تلقائيا.', 'Progress is kept locally in this browser for one day, then cleared automatically.'),
  noExternal: t('التوصيل الخارجي معطّل في المعاينة. لا يُستدعى ساعي ولا مزوّد توصيل.', 'External delivery is disabled in this preview. No courier or delivery provider is called.'),
  noPay: t('الدفع الحقيقي معطّل. المبالغ والإيصالات وهمية ولا تُنشأ دفعة.', 'Real payments are disabled. Amounts and receipts are fictitious; no charge is created.'),
  quotaSteps: t('خطوات متبقية في هذه الجلسة', 'Steps left in this session'),
  quotaResets: t('عمليات إعادة متبقية', 'Resets left'),
  quotaBlocked: t('بلغت حد هذه الجلسة. ابدأ من جديد أو عد لاحقا بعد انتهاء المدة.', 'This session hit its limit. Start again, or come back after it expires.'),
  resumeLink: t('رابط استئناف المعاينة', 'Resume link'),
  resumeNote: t('احتفظ بالرابط لتكمل من أي متصفح خلال يوم واحد. لا تشاركه: من يملكه يصل إلى هذه المعاينة التجريبية فقط.', 'Keep it to continue from any browser within a day. Do not share it: whoever has it can reach this synthetic preview only.'),
  previewLead: t('عند طلب تجربة كاملة ننسخ فقط إعداد:', 'On a full trial request only this configuration is copied:'),
  previewNone: t('لا شيء بعد', 'nothing yet'),
  previewNot: t('لا تُنسخ أي بيانات تجريبية أو أشخاص أو إيصالات.', 'No demo data, people or receipts are copied.'),
  wipe: t('امسح جلسة المعاينة', 'Clear preview session'),
};
