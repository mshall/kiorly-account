/**
 * Control Center administrative account migration apply (R-17).
 *
 * Marketplace dry-run (`GET …/migration-preview`) proposes mappings; Passport is the system of record
 * for role grants. This module applies an **explicit founder-approved** mapping only — never silent
 * auto-apply of the dry-run. Privilege expansion (minting product supers) is refused.
 */
import type { Account } from './accounts.js';
import { HttpError, type Ctx } from './services.js';

const PRODUCT_SUPERS = new Set(['marketplace_super_admin', 'business_super_admin']);
const BREAK_GLASS = new Set(['platform_owner', 'super_admin']);

export type MigrationMapping = {
  passportSub: string;
  fromRoles: string[];
  toRoles: string[];
};

export type MigrationApplyPlan =
  | { ok: true; founderApprovalRef: string; mappings: MigrationMapping[] }
  | { ok: false; code: string; message: string; details?: Record<string, unknown> };

/** Dry-run proposal mirror: legacy `super_admin` → `platform_owner`; never mint product supers. */
export function proposePassportRoles(roles: readonly string[]): {
  current: string[];
  proposed: string[];
  added: string[];
  removed: string[];
  privilegeExpansion: boolean;
} {
  const current = [...roles];
  const proposed = new Set<string>();
  for (const r of current) {
    if (r === 'super_admin') {
      proposed.add('platform_owner');
      continue;
    }
    proposed.add(r);
  }
  const proposedList = [...proposed];
  const added = proposedList.filter((r) => !current.includes(r));
  const removed = current.filter((r) => !proposed.has(r));
  const privilegeExpansion = added.some((r) => PRODUCT_SUPERS.has(r));
  return { current, proposed: proposedList, added, removed, privilegeExpansion };
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/**
 * Validate an apply body. Requires:
 * - founderApprovalRef (8–128 chars, opaque ticket/decision id)
 * - mappings[] with passportSub + fromRoles + toRoles
 * Refuses privilege expansion and product-super minting.
 */
export function planMigrationApply(body: Record<string, unknown>): MigrationApplyPlan {
  const ref = typeof body?.founderApprovalRef === 'string' ? body.founderApprovalRef.trim() : '';
  if (ref.length < 8 || ref.length > 128) {
    return { ok: false, code: 'FOUNDER_APPROVAL_REQUIRED', message: 'founderApprovalRef of 8 to 128 characters is required (dry-run stays GET-only without it)' };
  }
  if (!Array.isArray(body?.mappings) || body.mappings.length === 0) {
    return { ok: false, code: 'MAPPINGS_REQUIRED', message: 'mappings[] of explicit passportSub/fromRoles/toRoles is required' };
  }
  if (body.mappings.length > 200) {
    return { ok: false, code: 'MAPPINGS_TOO_LARGE', message: 'at most 200 mappings per apply' };
  }

  const mappings: MigrationMapping[] = [];
  for (const raw of body.mappings) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, code: 'MAPPING_INVALID', message: 'each mapping must be an object' };
    }
    const row = raw as Record<string, unknown>;
    const passportSub = typeof row.passportSub === 'string' ? row.passportSub.trim() : '';
    if (!passportSub || passportSub.length > 128) {
      return { ok: false, code: 'MAPPING_INVALID', message: 'passportSub is required', details: { passportSub } };
    }
    const fromRoles = Array.isArray(row.fromRoles) ? row.fromRoles.map(String) : null;
    const toRoles = Array.isArray(row.toRoles) ? row.toRoles.map(String) : null;
    if (!fromRoles || !toRoles) {
      return { ok: false, code: 'MAPPING_INVALID', message: 'fromRoles and toRoles arrays are required', details: { passportSub } };
    }
    if (toRoles.some((r) => PRODUCT_SUPERS.has(r) && !fromRoles.includes(r))) {
      return {
        ok: false,
        code: 'PRIVILEGE_EXPANSION',
        message: 'migration apply must not mint marketplace_super_admin or business_super_admin',
        details: { passportSub, toRoles },
      };
    }
    const proposed = proposePassportRoles(fromRoles);
    if (proposed.privilegeExpansion) {
      return { ok: false, code: 'PRIVILEGE_EXPANSION', message: 'proposed mapping expands product-super privileges', details: { passportSub } };
    }
    const normalized = [...new Set(toRoles)];
    if (!sameSet(normalized, proposed.proposed)) {
      return {
        ok: false,
        code: 'MAPPING_MISMATCH',
        message: 'toRoles must match the dry-run proposal for fromRoles (super_admin → platform_owner only)',
        details: { passportSub, expected: proposed.proposed, toRoles: normalized },
      };
    }
    mappings.push({ passportSub, fromRoles: [...fromRoles], toRoles: normalized });
  }

  return { ok: true, founderApprovalRef: ref, mappings };
}

export class ControlCenterMigration {
  constructor(private readonly c: Ctx) {}

  private requireOwner(actor: Account): void {
    if (!actor.roles.some((r) => BREAK_GLASS.has(r))) throw new HttpError(403, 'platform_owner_required');
  }

  /**
   * Apply founder-approved role mappings. Idempotent when already at toRoles.
   * Revokes sessions after a role change so tokens refresh with the new set.
   */
  async apply(actor: Account, body: Record<string, unknown>): Promise<{
    founderApprovalRef: string;
    applied: number;
    skipped: number;
    results: Array<{ passportSub: string; status: 'applied' | 'skipped' | 'not_found' | 'from_mismatch'; previous?: string[]; next?: string[] }>;
  }> {
    this.requireOwner(actor);
    const plan = planMigrationApply(body);
    if (!plan.ok) throw new HttpError(400, plan.code, { detail: plan.message, ...(plan.details ?? {}) });

    const results: Array<{ passportSub: string; status: 'applied' | 'skipped' | 'not_found' | 'from_mismatch'; previous?: string[]; next?: string[] }> = [];
    let applied = 0;
    let skipped = 0;

    for (const m of plan.mappings) {
      const acct = await this.c.accounts.findBySub(m.passportSub);
      if (!acct) {
        results.push({ passportSub: m.passportSub, status: 'not_found' });
        continue;
      }
      const current = [...acct.roles];
      if (!sameSet(current, m.fromRoles)) {
        // Soft refuse per row: founder must refresh dry-run if roles drifted.
        results.push({ passportSub: m.passportSub, status: 'from_mismatch', previous: current });
        continue;
      }
      if (sameSet(current, m.toRoles)) {
        skipped += 1;
        results.push({ passportSub: m.passportSub, status: 'skipped', previous: current, next: current });
        continue;
      }
      await this.c.pool.query(`UPDATE accounts SET roles = $2::jsonb WHERE sub = $1`, [acct.sub, JSON.stringify(m.toRoles)]);
      await this.c.hooks.revokeSessions(acct.sub);
      await this.c.audit.record('control_center.migration.applied', actor.sub, {
        founderApprovalRef: plan.founderApprovalRef,
        target: acct.sub,
        previous: current,
        next: m.toRoles,
      });
      applied += 1;
      results.push({ passportSub: m.passportSub, status: 'applied', previous: current, next: m.toRoles });
    }

    await this.c.audit.record('control_center.migration.apply_batch', actor.sub, {
      founderApprovalRef: plan.founderApprovalRef,
      applied,
      skipped,
      count: plan.mappings.length,
    });

    return { founderApprovalRef: plan.founderApprovalRef, applied, skipped, results };
  }
}
