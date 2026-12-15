import { describe, expect, it } from 'vitest';
import {
  ActivityNonceCache,
  signActivityRequest,
  verifyActivityRequest,
} from '../src/activity/hmac.js';

describe('R11-04 activity HMAC', () => {
  const secret = 'test-activity-secret-not-real-0123456789';
  const keys = new Map([['kiorly-marketplace', secret]]);

  it('accepts a valid signed request', () => {
    const body = JSON.stringify({ orgRefs: ['synth-a'] });
    const signed = signActivityRequest({
      secret,
      service: 'kiorly-marketplace',
      method: 'POST',
      path: '/api/v1/internal/activity/orgs/batch',
      body,
      timestampMs: 1_700_000_000_000,
      nonce: 'n1',
    });
    const v = verifyActivityRequest({
      headers: signed.headers,
      method: 'POST',
      path: '/api/v1/internal/activity/orgs/batch',
      body,
      serviceKeys: keys,
      nonceCache: new ActivityNonceCache(),
      nowMs: 1_700_000_000_000,
    });
    expect(v).toEqual({ ok: true, service: 'kiorly-marketplace' });
  });

  it('rejects bad signature, skew, unknown service, and replayed nonce', () => {
    const body = '{}';
    const signed = signActivityRequest({
      secret,
      service: 'kiorly-marketplace',
      method: 'POST',
      path: '/api/v1/internal/activity/capture',
      body,
      timestampMs: 1_700_000_000_000,
      nonce: 'n-replay',
    });
    const cache = new ActivityNonceCache();
    const base = {
      method: 'POST',
      path: '/api/v1/internal/activity/capture',
      body,
      serviceKeys: keys,
      nonceCache: cache,
      nowMs: 1_700_000_000_000,
    };

    expect(
      verifyActivityRequest({
        ...base,
        headers: { ...signed.headers, 'x-kiorly-signature': 'tampered' },
      }),
    ).toEqual({ ok: false, reason: 'BAD_SIGNATURE' });

    expect(
      verifyActivityRequest({
        ...base,
        headers: signed.headers,
        nowMs: 1_700_000_000_000 + 10 * 60_000,
      }),
    ).toEqual({ ok: false, reason: 'SKEW' });

    expect(
      verifyActivityRequest({
        ...base,
        headers: { ...signed.headers, 'x-kiorly-service': 'unknown' },
      }),
    ).toEqual({ ok: false, reason: 'UNKNOWN_SERVICE' });

    expect(verifyActivityRequest({ ...base, headers: signed.headers })).toEqual({
      ok: true,
      service: 'kiorly-marketplace',
    });
    expect(verifyActivityRequest({ ...base, headers: signed.headers })).toEqual({
      ok: false,
      reason: 'NONCE_REUSED',
    });
  });
});
