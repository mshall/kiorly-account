/**
 * FINAL-GAP-04 / CLOSE-008 — Passport authoritative structured workforce assignments.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { decodeJwt } from 'jose';
import {
  claimsFromAssignments,
  computeWorkforceAssignmentsDigest,
  permissionRefsForRole,
  proposeDraftsFromHeldRoles,
  reconcileProjectionAgainstPassport,
  WorkforceAssignments,
  WORKFORCE_ASSIGNMENT_POLICY_VERSION,
} from '../src/workforce-assignments.js';
import { roleAssignmentsForRoles } from '../src/control-center-seats.js';
import { startHarness, login, randomPhone, call, opsLogin, type Harness } from './helpers.js';

describe('FINAL-GAP-04 workforce assignment SoR (pure)', () => {
  it('catalog proposals are bootstrap helpers, not the live SoR shape alone', () => {
    const proposed = roleAssignmentsForRoles(['ops_admin']);
    expect(proposed?.[0]).toMatchObject({
      role: 'ops_admin',
      productScope: 'marketplace',
      countries: ['EG'],
      source: 'catalog_proposal',
    });
    expect(proposed?.[0]?.permissionRefs?.length).toBeGreaterThan(0);
    expect(proposed?.[0]?.countries).not.toContain('SA');
  });

  it('proposeDraftsFromHeldRoles is atomic per role (no product×country Cartesian)', () => {
    const drafts = proposeDraftsFromHeldRoles('sub_1', ['platform_owner', 'ops_admin', 'kiorly_finance'], {
      source: 'mapr_apply',
      approvalRef: 'MAPR-TEST',
    });
    expect(drafts).toHaveLength(3);
    expect(drafts.find((d) => d.role === 'ops_admin')).toMatchObject({
      countries: ['EG'],
      productScope: 'marketplace',
      approvalRef: 'MAPR-TEST',
    });
    expect(drafts.find((d) => d.role === 'kiorly_finance')).toMatchObject({
      countries: ['EG'],
      productScope: 'business',
    });
    expect(drafts.find((d) => d.role === 'platform_owner')?.countries).toEqual(['*']);
  });

  it('reconcile fails closed when Passport sync is unavailable', () => {
    expect(
      reconcileProjectionAgainstPassport({
        passportAvailable: false,
        passport: [],
        projection: [{ role: 'ops_admin' }],
      }),
    ).toMatchObject({ ok: false, code: 'PASSPORT_SYNC_UNAVAILABLE' });
  });

  it('reconcile refuses projection that expands beyond Passport (stale expanded perms)', () => {
    expect(
      reconcileProjectionAgainstPassport({
        passportAvailable: true,
        passport: [{ role: 'ops_admin', assignmentVersion: 1, status: 'ACTIVE' }],
        projection: [
          { role: 'ops_admin', assignmentVersion: 1, status: 'ACTIVE' },
          { role: 'platform_owner', assignmentVersion: 1, status: 'ACTIVE' },
        ],
      }),
    ).toMatchObject({ ok: false, code: 'PROJECTION_EXPANDS_PASSPORT' });
  });

  it('reconcile refuses local mutation when projection version is ahead of Passport', () => {
    expect(
      reconcileProjectionAgainstPassport({
        passportAvailable: true,
        passport: [{ role: 'ops_admin', assignmentVersion: 1, status: 'ACTIVE' }],
        projection: [{ role: 'ops_admin', assignmentVersion: 9, status: 'ACTIVE' }],
      }),
    ).toMatchObject({ ok: false, code: 'PROJECTION_AHEAD_OF_PASSPORT' });
  });

  it('reconcile allows projection that matches or is narrower than Passport', () => {
    expect(
      reconcileProjectionAgainstPassport({
        passportAvailable: true,
        passport: [
          { role: 'ops_admin', assignmentVersion: 2, status: 'ACTIVE' },
          { role: 'support', assignmentVersion: 1, status: 'ACTIVE' },
        ],
        projection: [{ role: 'ops_admin', assignmentVersion: 2, status: 'ACTIVE' }],
      }),
    ).toEqual({ ok: true, authority: 'PASSPORT' });
  });

  it('digest is stable and order-independent', () => {
    const a = {
      passportSub: 's1',
      role: 'ops_admin',
      productScope: 'marketplace' as const,
      countries: ['EG'],
      verticals: ['*'],
      organizations: ['*'],
      tenants: ['*'],
      facilities: ['*'],
      branches: ['*'],
      resources: ['*'],
      permissionRefs: permissionRefsForRole('ops_admin'),
      assignmentVersion: 1,
      status: 'ACTIVE' as const,
    };
    const b = { ...a, role: 'support', permissionRefs: permissionRefsForRole('support') };
    expect(computeWorkforceAssignmentsDigest([a, b])).toBe(computeWorkforceAssignmentsDigest([b, a]));
    expect(WORKFORCE_ASSIGNMENT_POLICY_VERSION).toMatch(/^cc-workforce-assignment-v/);
  });

  it('claimsFromAssignments drop REVOKED rows', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    const base = {
      passportSub: 's',
      permissionRefs: [] as string[],
      productScope: 'marketplace' as const,
      countries: ['EG'],
      verticals: ['*'],
      organizations: ['*'],
      tenants: ['*'],
      facilities: ['*'],
      branches: ['*'],
      resources: ['*'],
      effectiveFrom: null,
      effectiveUntil: null,
      approvalRef: null,
      assignmentVersion: 1,
      revokedAt: null,
      revokedBy: null,
      revokeReason: null,
      grantedBy: null,
      policyVersion: WORKFORCE_ASSIGNMENT_POLICY_VERSION,
      createdAt: now,
      updatedAt: now,
    };
    const claims = claimsFromAssignments(
      [
        { ...base, id: 'WAS-1', role: 'ops_admin', status: 'ACTIVE', source: 'catalog_bootstrap' },
        {
          ...base,
          id: 'WAS-2',
          role: 'support',
          status: 'REVOKED',
          revokedAt: now,
          revokedBy: 'x',
          revokeReason: 'test',
          source: 'seat_offboard',
        },
      ],
      now,
    );
    expect(claims.map((c) => c.role)).toEqual(['ops_admin']);
    expect(claims[0]?.assignmentVersion).toBe(1);
  });
});

describe('FINAL-GAP-04 workforce assignment SoR (HTTP + token)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  }, 120_000);
  afterAll(async () => {
    await h.stop();
  });
  beforeEach(async () => {
    h.clock.offset = 0;
    h.clock.totpOffset += 30;
    await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' });
  });

  it('materialises durable rows and mints kx_role_assignments from the SoR', async () => {
    const ops = await opsLogin(h);
    const claims = decodeJwt(ops.tokens.access_token) as {
      sub: string;
      kx_roles?: string[];
      kx_role_assignments?: Array<{
        role: string;
        countries: string[];
        productScope: string;
        assignmentVersion?: number;
        id?: string;
        permissionRefs?: string[];
        facilities?: string[];
      }>;
    };
    expect(claims.kx_roles).toContain('ops_admin');
    expect(claims.kx_role_assignments?.length).toBeGreaterThan(0);
    const seat = claims.kx_role_assignments!.find((a) => a.role === 'ops_admin');
    expect(seat).toMatchObject({ countries: ['EG'], productScope: 'marketplace' });
    expect(seat?.id).toMatch(/^WAS-/);
    expect(seat?.assignmentVersion).toBeGreaterThanOrEqual(1);
    expect(seat?.permissionRefs?.length).toBeGreaterThan(0);
    expect(seat?.facilities).toEqual(['*']);

    const store = new WorkforceAssignments({ pool: h.idp.pool });
    const rows = await store.listActive(claims.sub);
    expect(rows.some((row) => row.role === 'ops_admin' && row.status === 'ACTIVE')).toBe(true);
    const again = await store.ensureMaterialised(claims.sub, claims.kx_roles ?? ['ops_admin']);
    expect(again.filter((row) => row.role === 'ops_admin')).toHaveLength(1);
    expect(again.find((row) => row.role === 'ops_admin')!.assignmentVersion).toBe(
      rows.find((row) => row.role === 'ops_admin')!.assignmentVersion,
    );
  });

  it('patient tokens omit structured claim (LEGACY_ABSENT for marketplace)', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    const claims = decodeJwt(r.tokens.access_token) as { kx_role_assignments?: unknown };
    expect(claims.kx_role_assignments).toBeUndefined();
  });

  it('ops list + reconcile: expansion and sync-unavailable fail closed', async () => {
    const ops = await opsLogin(h);
    const t = ops.tokens.access_token;
    const sub = decodeJwt(t).sub as string;

    const listed = await call(h, t, 'GET', `/api/ops/workforce-assignments?passportSub=${encodeURIComponent(sub)}`);
    expect(listed.status).toBe(200);
    expect(listed.json.authority).toBe('PASSPORT');
    expect(listed.json.projection).toBe(false);
    expect(Array.isArray(listed.json.assignments)).toBe(true);
    expect(listed.json.assignments.length).toBeGreaterThan(0);

    const expand = await call(h, t, 'POST', '/api/ops/workforce-assignments/reconcile', {
      passportSub: sub,
      passportAvailable: true,
      projection: [
        { role: 'platform_owner', assignmentVersion: 1, status: 'ACTIVE' },
        { role: 'ops_admin', assignmentVersion: 1, status: 'ACTIVE' },
        { role: 'finance', assignmentVersion: 1, status: 'ACTIVE' },
      ],
    });
    expect(expand.status).toBe(409);
    expect(expand.json.error).toBe('PROJECTION_EXPANDS_PASSPORT');

    const unavailable = await call(h, t, 'POST', '/api/ops/workforce-assignments/reconcile', {
      passportSub: sub,
      passportAvailable: false,
      projection: [{ role: 'ops_admin', assignmentVersion: 1, status: 'ACTIVE' }],
    });
    expect(unavailable.status).toBe(409);
    expect(unavailable.json.error).toBe('PASSPORT_SYNC_UNAVAILABLE');
  });

  it('R-06 regression: MFA seat tokens still carry structured EG seats from SoR', async () => {
    const ops = await opsLogin(h);
    const claims = decodeJwt(ops.tokens.access_token) as {
      kx_roles: string[];
      kx_role_assignments?: Array<{ role: string; countries: string[]; id?: string; assignmentVersion?: number }>;
    };
    expect(claims.kx_role_assignments?.length).toBeGreaterThan(0);
    for (const a of claims.kx_role_assignments ?? []) {
      expect(claims.kx_roles).toContain(a.role);
      expect(a.id).toMatch(/^WAS-/);
      expect(a.assignmentVersion).toBeGreaterThanOrEqual(1);
      if (a.role === 'super_admin' || a.role === 'platform_owner') expect(a.countries).toEqual(['*']);
      else expect(a.countries).toEqual(['EG']);
    }
  });
});
