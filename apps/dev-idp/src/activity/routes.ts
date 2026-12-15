/**
 * R11-04 — `/api/v1/internal/activity/*` signed internal routes.
 *
 * Auth: HMAC service attestation (no end-user bearer). Operator bearer is optional
 * for future ops console reads; Marketplace S2S uses HMAC alone.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readBody, send } from '../http.js';
import { HttpError } from '../services.js';
import {
  ActivityNonceCache,
  loadActivityServiceKeys,
  verifyActivityRequest,
} from './hmac.js';
import type { ActivityCaptureKind } from './contract.js';
import { ActivityService, ActivityServiceError } from './service.js';
import type { ActivityStore } from './store.js';
import type { Audit } from '../audit.js';

export interface ActivityApiDeps {
  store: ActivityStore;
  audit: Audit;
  serviceKeys: Map<string, string>;
  nonceCache: ActivityNonceCache;
  now?: () => Date;
  /** Optional operator role check when Authorization bearer present. */
  resolveOperator?: (req: IncomingMessage) => Promise<{ sub: string; roles: string[] } | null>;
}

const ACTIVITY_PREFIX = '/api/v1/internal/activity';

export function isActivityPath(pathname: string): boolean {
  return pathname === ACTIVITY_PREFIX || pathname.startsWith(`${ACTIVITY_PREFIX}/`);
}

export async function handleActivityApi(
  deps: ActivityApiDeps,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  if (!isActivityPath(url.pathname)) return false;

  const method = req.method ?? 'GET';
  const raw = method === 'GET' || method === 'HEAD' ? Buffer.alloc(0) : await readBody(req);
  const path = url.pathname;

  if (!deps.serviceKeys.size) {
    send(res, 503, { error: 'ACTIVITY_SERVICE_KEYS_NOT_CONFIGURED' });
    return true;
  }

  const verified = verifyActivityRequest({
    headers: req.headers,
    method,
    path,
    body: raw,
    serviceKeys: deps.serviceKeys,
    nonceCache: deps.nonceCache,
  });
  if (!verified.ok) {
    send(res, 401, { error: `ACTIVITY_HMAC_${verified.reason}` });
    return true;
  }

  // Optional operator authorization for sensitive ops (prune / production-scoped reads).
  if (deps.resolveOperator && req.headers.authorization) {
    const op = await deps.resolveOperator(req);
    if (!op) {
      send(res, 401, { error: 'invalid_token' });
      return true;
    }
    const allowed = op.roles.some((r) =>
      ['platform_owner', 'super_admin', 'identity_provider_steward', 'ops_admin'].includes(r),
    );
    if (!allowed) {
      send(res, 403, { error: 'operator_role_required' });
      return true;
    }
  }

  const svc = new ActivityService(deps.store, deps.audit, deps.now);

  try {
    if (path === `${ACTIVITY_PREFIX}/orgs/batch` && method === 'POST') {
      const body = parseJson(raw);
      const orgRefs = Array.isArray(body.orgRefs) ? body.orgRefs.map(String) : [];
      const productKey = body.productKey == null ? null : String(body.productKey);
      const liveCutover = body.liveCutover === true;
      const out = await svc.batchRead({ orgRefs, productKey, liveCutover });
      send(res, 200, out);
      return true;
    }

    if (path === `${ACTIVITY_PREFIX}/capture` && method === 'POST') {
      const body = parseJson(raw);
      const kind = String(body.kind ?? '') as ActivityCaptureKind;
      const out = await svc.capture({
        orgRef: String(body.orgRef ?? ''),
        productKey: body.productKey == null ? null : String(body.productKey),
        kind,
        occurredAt: String(body.occurredAt ?? ''),
        eventKind: body.eventKind == null ? null : String(body.eventKind),
        workforceMembershipId:
          body.workforceMembershipId == null ? null : String(body.workforceMembershipId),
        workforceVerified: body.workforceVerified === true,
        service: verified.service,
      });
      send(res, 201, { signal: out, evidence: 'BUILT' });
      return true;
    }

    if (path === `${ACTIVITY_PREFIX}/retention/prune` && method === 'POST') {
      const body = parseJson(raw);
      const days = Number(body.retentionDays ?? 90);
      if (!Number.isFinite(days) || days < 1 || days > 730) {
        send(res, 400, { error: 'RETENTION_DAYS_INVALID' });
        return true;
      }
      const deleted = await deps.store.pruneAudit(days);
      send(res, 200, { deleted, evidence: 'BUILT' });
      return true;
    }

    if (path === `${ACTIVITY_PREFIX}/health` && method === 'GET') {
      send(res, 200, {
        status: 'ok',
        schema: 'kiorly.activity-signal.v1',
        apiVersion: 'v1',
        service: verified.service,
        evidence: 'BUILT',
      });
      return true;
    }

    send(res, 404, { error: 'not_found' });
    return true;
  } catch (e) {
    if (e instanceof ActivityServiceError) {
      send(res, e.status, { error: e.code, message: e.message });
      return true;
    }
    if (e instanceof HttpError) {
      send(res, e.status, { error: e.code, ...e.extra });
      return true;
    }
    throw e;
  }
}

function parseJson(raw: Buffer): Record<string, unknown> {
  if (!raw.length) return {};
  try {
    const v = JSON.parse(raw.toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new ActivityServiceError(400, 'invalid_json');
  }
}

export function createActivityApiFromEnv(input: {
  store: ActivityStore;
  audit: Audit;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  resolveOperator?: ActivityApiDeps['resolveOperator'];
}): ActivityApiDeps {
  return {
    store: input.store,
    audit: input.audit,
    serviceKeys: loadActivityServiceKeys(input.env ?? process.env),
    nonceCache: new ActivityNonceCache(),
    now: input.now,
    resolveOperator: input.resolveOperator,
  };
}
