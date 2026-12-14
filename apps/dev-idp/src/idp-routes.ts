/**
 * /api/v1/idp/* S2S control-plane routes (CLOSE-009/010).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiDeps, Caller } from './api.js';
import type { Account } from './accounts.js';
import { HttpError } from './services.js';
import type { IdpApprovalKind } from '@kiorly/idp-provider';

async function json(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

async function steward(d: ApiDeps, caller: Caller): Promise<Account> {
  const a = await d.accounts.findBySub(caller.sub);
  if (!a) throw new HttpError(404, 'not_found');
  const roles = a.roles;
  if (!roles.some((r) => ['identity_provider_steward', 'platform_owner', 'super_admin'].includes(r))) {
    throw new HttpError(403, 'idp_steward_required');
  }
  return a;
}

const seg = (p: string) => p.split('/').filter(Boolean);

export async function handleIdpV1(d: ApiDeps, caller: Caller, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const s = seg(url.pathname);
  if (s[0] !== 'api' || s[1] !== 'v1' || s[2] !== 'idp') return false;
  const cp = d.idpControlPlane;
  if (!cp) throw new HttpError(503, 'idp_control_plane_unavailable');
  const m = req.method ?? 'GET';
  cp.assertServiceAttestation(req, caller.clientId);
  const actor = await steward(d, caller);
  const ok = (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
    return true;
  };

  if (s.length === 4 && s[3] === 'health' && m === 'GET') return ok(200, await cp.health());
  if (s.length === 4 && s[3] === 'summary' && m === 'GET') return ok(200, await cp.summary(actor));
  if (s.length === 4 && s[3] === 'provider-management' && m === 'GET') return ok(200, await cp.providerManagement(actor));
  if (s.length === 4 && s[3] === 'capabilities' && m === 'GET') return ok(200, cp.capabilities(actor));
  if (s.length === 4 && s[3] === 'modes' && m === 'GET') return ok(200, await cp.modes(actor));
  if (s.length === 4 && s[3] === 'configs' && m === 'GET') return ok(200, await cp.listConfigs(actor));
  if (s.length === 5 && s[3] === 'configs' && s[4] === 'drafts' && m === 'POST') return ok(201, await cp.createDraft(actor, await json(req)));
  if (s.length === 6 && s[3] === 'configs' && s[5] === 'draft' && m === 'PATCH') return ok(200, await cp.patchDraft(actor, s[4]!, await json(req)));
  if (s.length === 6 && s[3] === 'configs' && s[5] === 'validate' && m === 'POST') return ok(200, await cp.validateConfig(actor, s[4]!));
  if (s.length === 6 && s[3] === 'configs' && s[5] === 'connectivity' && m === 'POST') return ok(200, await cp.connectivity(actor, s[4]!));
  if (s.length === 6 && s[3] === 'configs' && s[5] === 'activate' && m === 'POST') return ok(200, await cp.activateConfig(actor, s[4]!, await json(req)));
  if (s.length === 4 && s[3] === 'approvals' && m === 'GET') return ok(200, await cp.listApprovals(actor));
  if (s.length === 4 && s[3] === 'approvals' && m === 'POST') {
    const b = await json(req);
    return ok(201, await cp.requestApproval(actor, String(b.kind) as IdpApprovalKind, String(b.subjectRef ?? ''), b.payload ?? b));
  }
  if (s.length === 5 && s[3] === 'approvals' && m === 'GET') return ok(200, await cp.getApproval(s[4]!));
  if (s.length === 6 && s[3] === 'approvals' && s[5] === 'approve' && m === 'POST') return ok(200, await cp.approve(actor, s[4]!, await json(req)));
  if (s.length === 5 && s[3] === 'cohorts' && s[4] === 'synthetic' && m === 'POST') return ok(201, await cp.createSyntheticCohort(actor, await json(req)));
  if (s.length === 5 && s[3] === 'migration' && s[4] === 'readiness' && m === 'GET') return ok(200, await cp.migrationReadiness(actor));
  if (s.length === 5 && s[3] === 'migration' && s[4] === 'jobs' && m === 'GET') return ok(200, await cp.listMigrationJobs(actor));
  if (s.length === 5 && s[3] === 'migration' && s[4] === 'jobs' && m === 'POST') return ok(201, await cp.createMigrationJob(actor, await json(req)));
  if (s.length === 6 && s[3] === 'migration' && s[4] === 'jobs' && m === 'GET') return ok(200, await cp.getMigrationJob(actor, s[5]!));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'preview' && m === 'POST') return ok(200, await cp.migrationPreview(actor, s[5]!));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'execute' && m === 'POST') return ok(200, await cp.migrationExecute(actor, s[5]!, await json(req)));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'resume' && m === 'POST') return ok(200, await cp.migrationResume(actor, s[5]!, await json(req)));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'retry' && m === 'POST') return ok(200, await cp.migrationRetry(actor, s[5]!, await json(req)));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'reconcile' && m === 'POST') return ok(200, await cp.migrationReconcile(actor, s[5]!, await json(req)));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'rollback' && m === 'POST') return ok(200, await cp.migrationRollback(actor, s[5]!, await json(req)));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'history' && m === 'GET') return ok(200, await cp.migrationHistory(actor, s[5]!));
  if (s.length === 7 && s[3] === 'migration' && s[4] === 'jobs' && s[6] === 'evidence' && m === 'GET') return ok(200, await cp.migrationEvidenceExport(actor, s[5]!));
  const session = { sub: caller.sub, acr: caller.acr, amr: caller.amr, authTime: caller.authTime };
  if (s.length === 5 && s[3] === 'modes' && s[4] === 'transition-execute' && m === 'POST') return ok(200, await cp.transitionModeExecute(actor, await json(req)));
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'break-glass' && m === 'POST') {
    return ok(200, await cp.breakGlass(actor, session, await json(req)));
  }
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'config' && m === 'GET') return ok(200, await cp.recoveryConfig(actor));
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'validate' && m === 'POST') return ok(200, await cp.validateRecovery(actor));
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'preflight' && m === 'POST') return ok(200, await cp.recoveryPreflight(actor, await json(req)));
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'probes' && m === 'POST') return ok(200, await cp.recoveryProbes(actor));
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'drill' && m === 'POST') {
    return ok(200, await cp.recoveryDrill(actor, session, await json(req)));
  }
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'infra-attest' && m === 'POST') {
    return ok(201, await cp.mintInfraConsoleAttestation(actor, session, await json(req)));
  }
  if (s.length === 5 && s[3] === 'recovery' && s[4] === 'execute' && m === 'POST') {
    return ok(200, await cp.administrativeRecovery(actor, session, await json(req)));
  }
  if (s.length === 4 && s[3] === 'audit' && m === 'GET') return ok(200, cp.auditRecent(actor));

  throw new HttpError(404, 'not_found');
}