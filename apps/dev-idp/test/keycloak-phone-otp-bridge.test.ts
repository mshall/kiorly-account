import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import {
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  KEYCLOAK_PHONE_OTP_SPI_PATHS,
  PassportPhoneOtpSpiClient,
} from '@kiorly/otp-sender';
import { KeycloakPhoneOtpBridge } from '../src/keycloak-phone-otp-bridge.js';

class FakeAudit {
  rows: Array<{ type: string; data: Record<string, unknown> }> = [];
  async record(type: string, _sub: string | null, data: Record<string, unknown> = {}) {
    this.rows.push({ type, data });
  }
}

async function withBridge(activated: boolean, fn: (base: string, bridge: KeycloakPhoneOtpBridge, audit: FakeAudit) => Promise<void>) {
  const audit = new FakeAudit();
  const bridge = new KeycloakPhoneOtpBridge({
    audit: audit as never,
    activated,
    sessionSecret: 'test-session-secret-32chars-min!!',
    spiKey: 'test-spi-key',
  });
  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!(await bridge.handle(req, res, url.pathname))) {
        res.writeHead(404);
        res.end('missing');
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  try {
    await fn(`http://127.0.0.1:${port}`, bridge, audit);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

async function post(base: string, path: string, body: unknown, key = 'test-spi-key') {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-kiorly-keycloak-otp-key': key,
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

describe('Keycloak phone OTP Passport bridge (FINAL-GAP-08)', () => {
  it('refuses traffic when bridge is not activated (Cognito remains default)', async () => {
    await withBridge(false, async (base) => {
      const r = await post(base, KEYCLOAK_PHONE_OTP_SPI_PATHS.request, {
        protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
        phone: '+201000000001',
        ip: '203.0.113.1',
        locale: 'en',
        realm: 'kiorly-consumer',
      });
      expect(r.status).toBe(403);
      expect(r.json.reason).toBe('delivery_gated');
    });
  });

  it('request/verify with synthetic delivery; audit has no OTP', async () => {
    await withBridge(true, async (base, bridge, audit) => {
      const req = await post(base, KEYCLOAK_PHONE_OTP_SPI_PATHS.request, {
        protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
        phone: '01000000001',
        ip: '203.0.113.1',
        locale: 'ar',
        realm: 'kiorly-consumer',
      });
      expect(req.status).toBe(200);
      expect(req.json.ok).toBe(true);
      const challengeId = String(req.json.challengeId);
      const session = req.json.session as { token: string };
      const code = bridge.channel.lastCodeFor('+201000000001')!;
      const verify = await post(base, KEYCLOAK_PHONE_OTP_SPI_PATHS.verify, {
        protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
        challengeId,
        sessionToken: session.token,
        code,
      });
      expect(verify.status).toBe(200);
      expect(verify.json.ok).toBe(true);
      expect(verify.json.phoneVerified).toBe(true);
      const blob = JSON.stringify(audit.rows);
      expect(blob).not.toContain(code);
      expect(blob).not.toMatch(/"code"\s*:/);
    });
  });

  it('rejects bad SPI key and privileged realm', async () => {
    await withBridge(true, async (base) => {
      const badKey = await post(
        base,
        KEYCLOAK_PHONE_OTP_SPI_PATHS.request,
        {
          protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
          phone: '+201000000001',
          ip: '203.0.113.1',
          locale: 'en',
          realm: 'kiorly-consumer',
        },
        'wrong-key',
      );
      expect(badKey.status).toBe(401);

      const priv = await post(base, KEYCLOAK_PHONE_OTP_SPI_PATHS.request, {
        protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
        phone: '+201000000001',
        ip: '203.0.113.1',
        locale: 'en',
        realm: 'kiorly-privileged',
      });
      expect(priv.status).toBe(403);
      expect(priv.json.reason).toBe('realm_not_allowed');
    });
  });

  it('SPI client completes ownership → Passport session → product access (server-minted subjects)', async () => {
    await withBridge(true, async (base, bridge, audit) => {
      const client = new PassportPhoneOtpSpiClient({
        passportBaseUrl: base,
        spiKey: 'test-spi-key',
      });
      const req = await client.request({
        phone: '01000000001',
        ip: '203.0.113.9',
        locale: 'en',
        realm: 'kiorly-consumer',
      });
      expect(req.status).toBe(200);
      expect(req.body.ok).toBe(true);
      const challengeId = String(req.body.challengeId);
      const session = req.body.session as { token: string };
      const code = bridge.channel.lastCodeFor('+201000000001')!;
      const verify = await client.verify({ challengeId, sessionToken: session.token, code });
      expect(verify.status).toBe(200);
      expect(verify.body.ok).toBe(true);
      const ownership = verify.body.ownership as {
        phone: string;
        phoneVerified: true;
        verifiedAt: string;
        proofToken: string;
        realm: string;
        challengeId: string;
      };
      // R9-04: client-supplied canonicalSub is refused without SoR resolver.
      const forged = await client.complete({
        ownership,
        clientId: 'kiorly-home',
        canonicalSub: 'passport-sub-sec04',
      });
      expect(forged.status).toBe(403);
      expect(forged.body.ok).toBe(false);

      const complete = await client.complete({
        ownership,
        clientId: 'kiorly-home',
      });
      expect(complete.status).toBe(200);
      expect(complete.body.ok).toBe(true);
      expect(complete.body.authoritativePath).toBe('passport_mediated');
      expect(complete.body.hostedKeycloakPassClaimed).toBe(false);
      expect(typeof complete.body.canonicalSub).toBe('string');
      expect(complete.body.canonicalSub).not.toBe('passport-sub-sec04');
      const sessionOut = complete.body.passportSession as { sid: string; ticket: string };
      expect(sessionOut.sid).toBeTruthy();
      expect(bridge.completion.verifyPassportSessionTicket(sessionOut.ticket, sessionOut.sid)).toBe(true);
      const access = complete.body.productAccess as { authorized: boolean; clientId: string };
      expect(access.authorized).toBe(true);
      expect(access.clientId).toBe('kiorly-home');
      const binding = complete.body.keycloakBinding as { autoLinkForbidden: boolean; mode: string };
      expect(binding.autoLinkForbidden).toBe(true);
      expect(binding.mode).toBe('explicit');
      // Replay of the same ownership proof must fail.
      const replay = await client.complete({ ownership, clientId: 'kiorly-home' });
      expect(replay.status).toBe(400);
      expect(replay.body.reason).toBe('already_used');
      const blob = JSON.stringify(audit.rows);
      expect(blob).not.toContain(code);
      expect(blob).not.toContain(sessionOut.ticket);
    });
  });

  it('R9-04: SoR resolver binds authoritative subjects; mismatch is refused', async () => {
    const audit = new FakeAudit();
    const bridge = new KeycloakPhoneOtpBridge({
      audit: audit as never,
      activated: true,
      sessionSecret: 'test-session-secret-32chars-min!!',
      spiKey: 'test-spi-key',
      resolveCanonicalIdentity: async ({ clientCanonicalSub }) => {
        if (clientCanonicalSub && clientCanonicalSub !== 'passport-sor-1') {
          return {
            ok: false,
            reason: 'canonical_sub_mismatch',
            message: { en: 'mismatch', ar: 'mismatch' },
          };
        }
        return {
          ok: true,
          canonicalSub: 'passport-sor-1',
          keycloakSubject: 'kc-bound-1',
          keycloakIssuer: 'http://127.0.0.1:8088/realms/kiorly-consumer',
          source: 'passport_account',
        };
      },
    });
    const server = createServer((req, res) => {
      void (async () => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (!(await bridge.handle(req, res, url.pathname))) {
          res.writeHead(404);
          res.end('missing');
        }
      })();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    try {
      const client = new PassportPhoneOtpSpiClient({ passportBaseUrl: base, spiKey: 'test-spi-key' });
      const req = await client.request({
        phone: '+201000000001',
        ip: '203.0.113.11',
        locale: 'en',
        realm: 'kiorly-consumer',
      });
      const challengeId = String(req.body.challengeId);
      const session = req.body.session as { token: string };
      const code = bridge.channel.lastCodeFor('+201000000001')!;
      const verify = await client.verify({ challengeId, sessionToken: session.token, code });
      const ownership = verify.body.ownership as {
        phone: string;
        phoneVerified: true;
        verifiedAt: string;
        proofToken: string;
        realm: string;
        challengeId: string;
      };
      const bad = await client.complete({
        ownership,
        clientId: 'kiorly-home',
        canonicalSub: 'attacker-sub',
      });
      expect(bad.status).toBe(403);
      const ok = await client.complete({ ownership, clientId: 'kiorly-home' });
      expect(ok.status).toBe(200);
      expect(ok.body.canonicalSub).toBe('passport-sor-1');
      expect(ok.body.identitySource).toBe('passport_account');
      expect(ok.body.hostedKeycloakPassClaimed).toBe(false);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
  });
});
