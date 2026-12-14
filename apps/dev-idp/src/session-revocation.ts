/**
 * FINAL-R9-01 / FINAL-SEC-03 — Passport SessionRevocationLookup for external coexistence bearers.
 *
 * Wired into `authenticateCoexistenceBearer` via `sessions.assertActive`. Synthetic sid/jti values
 * are never invented as proof of an active provider session: missing sid relies on short-lived
 * access-token bounds plus this denylist / lifecycle / assignment / account checks.
 *
 * Cognito remains default; Keycloak cutover OFF; no insecure fallback.
 */
import { randomUUID } from 'node:crypto';
import type { JWTPayload } from 'jose';
import type {
  IdpBackendKind,
  IdentityLifecycleStore,
  SessionRevocationLookup,
} from '@kiorly/idp-provider';
import type { Pool } from './db.js';
import type { Accounts } from './accounts.js';

export const COEXISTENCE_REVOCATION_DDL = `
CREATE TABLE IF NOT EXISTS idp_coexistence_revocations (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('jti', 'sid', 'subject', 'issuer_subject')),
  issuer text,
  provider text CHECK (provider IS NULL OR provider IN ('cognito', 'keycloak')),
  jti text,
  sid text,
  canonical_sub text,
  provider_subject text,
  reason text,
  revoked_at timestamptz NOT NULL DEFAULT now(),
  not_before timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_jti ON idp_coexistence_revocations (jti) WHERE jti IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_sid ON idp_coexistence_revocations (sid) WHERE sid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_sub ON idp_coexistence_revocations (canonical_sub, not_before) WHERE canonical_sub IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_issuer_sub ON idp_coexistence_revocations (issuer, provider_subject) WHERE issuer IS NOT NULL AND provider_subject IS NOT NULL;
`;

export type CoexistenceRevocationKind = 'jti' | 'sid' | 'subject' | 'issuer_subject';

export type RecordCoexistenceRevocationInput = {
  kind: CoexistenceRevocationKind;
  reason: string;
  issuer?: string;
  provider?: IdpBackendKind;
  jti?: string;
  sid?: string;
  canonicalSub?: string;
  providerSubject?: string;
  notBefore?: Date;
  expiresAt?: Date | null;
};

/** Additive DDL — safe to re-run. */
export async function ensureCoexistenceRevocationSchema(pool: Pool): Promise<void> {
  await pool.query(COEXISTENCE_REVOCATION_DDL);
}

export async function recordCoexistenceRevocation(
  pool: Pool,
  input: RecordCoexistenceRevocationInput,
): Promise<string> {
  const id = `CREV-${randomUUID()}`;
  const notBefore = input.notBefore ?? new Date();
  await pool.query(
    `INSERT INTO idp_coexistence_revocations
       (id, kind, issuer, provider, jti, sid, canonical_sub, provider_subject, reason, not_before, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,$11::timestamptz)`,
    [
      id,
      input.kind,
      input.issuer ?? null,
      input.provider ?? null,
      input.jti ?? null,
      input.sid ?? null,
      input.canonicalSub ?? null,
      input.providerSubject ?? null,
      input.reason.slice(0, 300),
      notBefore.toISOString(),
      input.expiresAt ? input.expiresAt.toISOString() : null,
    ],
  );
  return id;
}

export async function revokeCoexistenceSubject(
  pool: Pool,
  canonicalSub: string,
  reason: string,
  opts?: { provider?: IdpBackendKind; notBefore?: Date },
): Promise<string> {
  return recordCoexistenceRevocation(pool, {
    kind: 'subject',
    canonicalSub,
    provider: opts?.provider,
    reason,
    notBefore: opts?.notBefore,
  });
}

export async function revokeCoexistenceJti(
  pool: Pool,
  jti: string,
  reason: string,
  opts?: { canonicalSub?: string; issuer?: string },
): Promise<string> {
  return recordCoexistenceRevocation(pool, {
    kind: 'jti',
    jti,
    canonicalSub: opts?.canonicalSub,
    issuer: opts?.issuer,
    reason,
  });
}

export async function revokeCoexistenceSid(
  pool: Pool,
  sid: string,
  reason: string,
  opts?: { canonicalSub?: string; issuer?: string },
): Promise<string> {
  return recordCoexistenceRevocation(pool, {
    kind: 'sid',
    sid,
    canonicalSub: opts?.canonicalSub,
    issuer: opts?.issuer,
    reason,
  });
}

function claimAssignmentVersions(claims: JWTPayload): Array<{ role?: string; version: number }> {
  const out: Array<{ role?: string; version: number }> = [];
  const top = (claims as { kx_assignment_version?: unknown }).kx_assignment_version;
  if (typeof top === 'number' && Number.isFinite(top)) out.push({ version: top });
  else if (typeof top === 'string' && top.trim() && Number.isFinite(Number(top))) out.push({ version: Number(top) });

  const rows = (claims as { kx_role_assignments?: unknown }).kx_role_assignments;
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as { role?: unknown; assignmentVersion?: unknown; status?: unknown };
      if (typeof r.status === 'string' && r.status && r.status !== 'ACTIVE') continue;
      const v = r.assignmentVersion;
      const version =
        typeof v === 'number' && Number.isFinite(v)
          ? v
          : typeof v === 'string' && v.trim() && Number.isFinite(Number(v))
            ? Number(v)
            : undefined;
      if (version === undefined) continue;
      out.push({
        role: typeof r.role === 'string' ? r.role : undefined,
        version,
      });
    }
  }
  return out;
}

export type PassportSessionRevocationDeps = {
  pool: Pool;
  accounts?: Accounts;
  lifecycle?: IdentityLifecycleStore;
  now?: () => Date;
};

/**
 * Live assertActive for coexistence tokens.
 * Returns false → verifier raises SESSION_REVOKED or ASSIGNMENT_STALE.
 */
export function createPassportSessionRevocationLookup(
  deps: PassportSessionRevocationDeps,
): SessionRevocationLookup {
  return {
    async assertActive(opts) {
      const now = deps.now?.() ?? new Date();
      const iat =
        typeof opts.claims.iat === 'number' && Number.isFinite(opts.claims.iat) ? opts.claims.iat : undefined;

      // JIT denylist: jti / sid / subject not_before / issuer+provider_subject.
      // Missing sid is NOT treated as proof the provider session is alive.
      if (opts.jti) {
        const r = await deps.pool.query(
          `SELECT 1 FROM idp_coexistence_revocations
           WHERE kind = 'jti' AND jti = $1
             AND (expires_at IS NULL OR expires_at > $2::timestamptz)
           LIMIT 1`,
          [opts.jti, now.toISOString()],
        );
        if (r.rows[0]) return false;
      }
      if (opts.sid) {
        const r = await deps.pool.query(
          `SELECT 1 FROM idp_coexistence_revocations
           WHERE kind = 'sid' AND sid = $1
             AND (expires_at IS NULL OR expires_at > $2::timestamptz)
           LIMIT 1`,
          [opts.sid, now.toISOString()],
        );
        if (r.rows[0]) return false;
      }

      const subRev = await deps.pool.query<{ not_before: Date | string }>(
        `SELECT not_before FROM idp_coexistence_revocations
         WHERE kind = 'subject' AND canonical_sub = $1
           AND (expires_at IS NULL OR expires_at > $2::timestamptz)
         ORDER BY not_before DESC LIMIT 1`,
        [opts.canonicalSub, now.toISOString()],
      );
      if (subRev.rows[0]) {
        const nb = subRev.rows[0].not_before;
        const nbSec = Math.floor((nb instanceof Date ? nb : new Date(nb)).getTime() / 1000);
        // Tokens issued at/before subject revocation are dead; missing iat fails closed once revoked.
        if (iat === undefined || iat <= nbSec) return false;
      }

      const issSub = await deps.pool.query(
        `SELECT 1 FROM idp_coexistence_revocations
         WHERE kind = 'issuer_subject' AND issuer = $1 AND provider_subject = $2
           AND (expires_at IS NULL OR expires_at > $3::timestamptz)
         LIMIT 1`,
        [opts.issuer, opts.subject, now.toISOString()],
      );
      if (issSub.rows[0]) return false;

      // Account suspension / offboarding / tombstone (Passport accounts SoR).
      if (deps.accounts) {
        const acct = await deps.accounts.findAnyBySub(opts.canonicalSub);
        if (acct && acct.status !== 'active') return false;
      }

      // Provider lifecycle suspension (durable idp_lifecycle_state).
      if (deps.lifecycle) {
        const life = await deps.lifecycle.getState(opts.provider, opts.subject);
        if (life && life.status === 'suspended') return false;
      }

      // Assignment-version / revoked-assignment enforcement (Passport workforce SoR).
      const pinned = claimAssignmentVersions(opts.claims);
      if (pinned.length || opts.assignmentVersion != null) {
        const active = await deps.pool.query<{ role: string; assignment_version: number }>(
          `SELECT role, assignment_version FROM workforce_role_assignments
           WHERE passport_sub = $1 AND status = 'ACTIVE'`,
          [opts.canonicalSub],
        );
        const byRole = new Map(active.rows.map((row) => [row.role, Number(row.assignment_version) || 0]));
        const versions = [...byRole.values()];
        const maxActive = versions.length ? Math.max(...versions) : 0;

        const checks =
          pinned.length > 0
            ? pinned
            : opts.assignmentVersion != null
              ? [{ version: Number(opts.assignmentVersion) }]
              : [];

        for (const c of checks) {
          if (!active.rows.length) return false; // offboarded / all revoked
          if (c.role) {
            const current = byRole.get(c.role);
            if (current === undefined) return false;
            if (c.version !== current) return false;
          } else if (c.version !== maxActive) {
            return false;
          }
        }
      }

      return true;
    },
  };
}
