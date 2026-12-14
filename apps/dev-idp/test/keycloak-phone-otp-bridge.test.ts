import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import {
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  KEYCLOAK_PHONE_OTP_SPI_PATHS,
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
});
