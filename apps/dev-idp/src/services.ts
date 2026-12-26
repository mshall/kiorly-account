import type { Pool } from './db.js';
import type { IdpConfig } from './config.js';
import type { Accounts } from './accounts.js';
import type { Audit } from './audit.js';
import type { Events } from './events.js';
import type { Notifier } from './notify.js';
import type { SigningKey } from './keys.js';
import type { LogoutDispatcher } from './logout.js';

/** Shared dependencies for the KA-06/08/09/10/11 service modules. */
export interface Ctx {
  pool: Pool; cfg: IdpConfig; accounts: Accounts; audit: Audit; events: Events; notifier: Notifier;
  key: SigningKey; issuer: string; dispatcher: LogoutDispatcher; now: () => number; // epoch seconds
  /** Wired by the app after the API deps exist: revokes every session of a subject (back-channel logout included). */
  hooks: {
    revokeSessions: (sub: string) => Promise<void>;
    /** Revokes every session and grant (refresh tokens) of a subject except the one session the caller is using. */
    revokeOtherSessions?: (sub: string, keepSessionUid: string | undefined) => Promise<void>;
    /** R11-04: record interactive org/product context only (never fan out to all memberships). */
    captureActivityContext?: (input: {
      orgRef: string;
      productKey?: string | null;
      kind?: 'SUCCESSFUL_AUTH' | 'INTERACTIVE_SESSION' | 'MEANINGFUL_USAGE';
      eventKind?: string;
    }) => Promise<void>;
  };
  /** Where this Passport runs: trusted approvals (CC-SUP-001) are bound to it and refused anywhere else. */
  deployment: Deployment;
}

export interface Deployment {
  /** Declared environment id (KX_ENV, KIORLY_ENV, KIORLY_ENV, ENV_TAG; `kx-` prefix removed); `local` when none is declared. */
  environment: string;
  /** Identity realm the role grants live in (this issuer). */
  identityRealm: string;
  /** Subjects allowed to approve and execute a migration in founder-only environments (KX_MIGRATION_FOUNDER_APPROVER_SUBS); empty refuses all. */
  founderApproverSubs: string[];
}

export function deploymentFromEnv(env: NodeJS.ProcessEnv, issuer: string): Deployment {
  const v = (env.KX_ENV ?? env.KIORLY_ENV ?? env.KIORLY_ENV ?? env.ENV_TAG ?? '').trim().toLowerCase().replace(/^kx-/, '');
  return {
    environment: v === '' ? 'local' : v === 'pro' ? 'prod' : v,
    identityRealm: `passport:${issuer}`,
    founderApproverSubs: (env.KX_MIGRATION_FOUNDER_APPROVER_SUBS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  };
}

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly extra: Record<string, unknown> = {}) { super(code); }
}

export const nowDate = (c: Pick<Ctx, 'now'>): Date => new Date(c.now() * 1000);
