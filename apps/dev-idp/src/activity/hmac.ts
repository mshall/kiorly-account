/**
 * R11-04 — signed internal Activity API request authentication.
 *
 * Canonical string (same family as OTP hub / partner HMAC):
 *   `${timestamp}\n${nonce}\n${method}\n${path}\n${sha256(body)}`
 * Signature: base64url(HMAC-SHA256(secret, canonical))
 *
 * Headers:
 *   x-kiorly-service, x-kiorly-timestamp, x-kiorly-nonce, x-kiorly-signature
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const ACTIVITY_SERVICE_HEADER = 'x-kiorly-service';
export const ACTIVITY_TIMESTAMP_HEADER = 'x-kiorly-timestamp';
export const ACTIVITY_NONCE_HEADER = 'x-kiorly-nonce';
export const ACTIVITY_SIGNATURE_HEADER = 'x-kiorly-signature';

/** Default skew window for timestamp + nonce retention. */
export const ACTIVITY_HMAC_MAX_SKEW_MS = 5 * 60 * 1000;

export type ActivityHmacFailReason =
  | 'MISSING_HEADERS'
  | 'UNKNOWN_SERVICE'
  | 'SKEW'
  | 'BAD_SIGNATURE'
  | 'NONCE_REUSED';

export interface ActivityHmacParts {
  service: string;
  timestamp: string;
  nonce: string;
  signature: string;
}

export function sha256BodyHex(body: string | Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

export function activityCanonicalString(input: {
  timestamp: string;
  nonce: string;
  method: string;
  path: string;
  body: string | Buffer;
}): string {
  return [
    input.timestamp,
    input.nonce,
    input.method.toUpperCase(),
    input.path,
    sha256BodyHex(input.body),
  ].join('\n');
}

export function signActivityRequest(input: {
  secret: string;
  service: string;
  method: string;
  path: string;
  body?: string | Buffer;
  timestampMs?: number;
  nonce?: string;
}): { headers: Record<string, string>; timestamp: string; nonce: string; signature: string } {
  const timestamp = String(input.timestampMs ?? Date.now());
  const nonce = input.nonce ?? randomBytes(16).toString('base64url');
  const body = input.body ?? '';
  const canonical = activityCanonicalString({
    timestamp,
    nonce,
    method: input.method,
    path: input.path,
    body,
  });
  const signature = createHmac('sha256', input.secret).update(canonical).digest('base64url');
  return {
    timestamp,
    nonce,
    signature,
    headers: {
      [ACTIVITY_SERVICE_HEADER]: input.service,
      [ACTIVITY_TIMESTAMP_HEADER]: timestamp,
      [ACTIVITY_NONCE_HEADER]: nonce,
      [ACTIVITY_SIGNATURE_HEADER]: signature,
    },
  };
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** In-memory nonce replay cache (per process). Multi-instance deploys should back with Redis later. */
export class ActivityNonceCache {
  private readonly seen = new Map<string, number>();

  constructor(private readonly ttlMs = ACTIVITY_HMAC_MAX_SKEW_MS * 2) {}

  mark(service: string, nonce: string, now = Date.now()): boolean {
    this.gc(now);
    const key = `${service}:${nonce}`;
    if (this.seen.has(key)) return false;
    this.seen.set(key, now);
    return true;
  }

  private gc(now: number): void {
    for (const [k, t] of this.seen) {
      if (now - t > this.ttlMs) this.seen.delete(k);
    }
  }
}

export function parseActivityHmacHeaders(
  headers: Record<string, string | string[] | undefined>,
): ActivityHmacParts | null {
  const get = (name: string) => {
    const v = headers[name] ?? headers[name.toLowerCase()];
    return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
  };
  const service = get(ACTIVITY_SERVICE_HEADER).trim();
  const timestamp = get(ACTIVITY_TIMESTAMP_HEADER).trim();
  const nonce = get(ACTIVITY_NONCE_HEADER).trim();
  const signature = get(ACTIVITY_SIGNATURE_HEADER).trim();
  if (!service || !timestamp || !nonce || !signature) return null;
  return { service, timestamp, nonce, signature };
}

export function verifyActivityRequest(input: {
  headers: Record<string, string | string[] | undefined>;
  method: string;
  path: string;
  body: string | Buffer;
  serviceKeys: Map<string, string>;
  nonceCache: ActivityNonceCache;
  nowMs?: number;
  maxSkewMs?: number;
}): { ok: true; service: string } | { ok: false; reason: ActivityHmacFailReason } {
  const parts = parseActivityHmacHeaders(input.headers);
  if (!parts) return { ok: false, reason: 'MISSING_HEADERS' };
  const secret = input.serviceKeys.get(parts.service);
  if (!secret) return { ok: false, reason: 'UNKNOWN_SERVICE' };

  const now = input.nowMs ?? Date.now();
  const maxSkew = input.maxSkewMs ?? ACTIVITY_HMAC_MAX_SKEW_MS;
  const ts = Number(parts.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > maxSkew) return { ok: false, reason: 'SKEW' };

  const canonical = activityCanonicalString({
    timestamp: parts.timestamp,
    nonce: parts.nonce,
    method: input.method,
    path: input.path,
    body: input.body,
  });
  const expect = createHmac('sha256', secret).update(canonical).digest('base64url');
  if (!safeEqualStr(expect, parts.signature)) return { ok: false, reason: 'BAD_SIGNATURE' };

  if (!input.nonceCache.mark(parts.service, parts.nonce, now)) {
    return { ok: false, reason: 'NONCE_REUSED' };
  }
  return { ok: true, service: parts.service };
}

/** Parse KX_ACTIVITY_SERVICE_KEYS JSON (or fall back to KX_IDP_SERVICE_KEYS). */
export function loadActivityServiceKeys(env: NodeJS.ProcessEnv = process.env): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of ['KX_ACTIVITY_SERVICE_KEYS', 'KX_IDP_SERVICE_KEYS'] as const) {
    const raw = (env[key] ?? '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed)) if (k && v) out.set(k, v);
      if (out.size) return out;
    } catch {
      /* try next */
    }
  }
  return out;
}
