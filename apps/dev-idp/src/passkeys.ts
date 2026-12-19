import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse,
  type RegistrationResponseJSON, type PublicKeyCredentialCreationOptionsJSON,
  type AuthenticationResponseJSON, type PublicKeyCredentialRequestOptionsJSON, type AuthenticatorTransport,
} from '@simplewebauthn/server';
import type { Pool } from './db.js';
import type { Account } from './accounts.js';
import { authenticatorDataCounter, isCounterRollback } from './alt-factor-policy.js';

export interface PasskeyAssertion { sub: string; credentialId: string; userVerified: boolean; backedUp: boolean }

/** Lifecycle hooks (audit + user notification). Optional so the class stays usable on its own; a failing hook never breaks the sign-in. */
export interface PasskeyEvents {
  suspended?: (sub: string, credentialId: string, reason: 'counter_regression') => Promise<void>;
}

/** Failed assertions per credential inside the window before the credential refuses assertions for the rest of it (rule h: rate limit). */
export const PASSKEY_FAIL_LIMIT = 5;
export const PASSKEY_FAIL_WINDOW_SECONDS = 900;

/** Passkey registration AND login/step-up assertions (KA-03, KA-10) behind flag `account.passkeys`. The library does all WebAuthn crypto. */
export class Passkeys {
  constructor(private readonly pool: Pool, private readonly rp: { id: string; name: string; origin: string }, private readonly events: PasskeyEvents = {}) {}

  async options(a: Account, key: string): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const existing = await this.pool.query(`SELECT credential_id FROM passkeys WHERE sub=$1`, [a.sub]);
    const opts = await generateRegistrationOptions({
      rpName: this.rp.name, rpID: this.rp.id, userName: a.phone ?? a.sub, userDisplayName: a.name ?? 'Kiorly',
      userID: new TextEncoder().encode(a.sub),
      attestationType: 'none',
      excludeCredentials: existing.rows.map((r) => ({ id: r.credential_id })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    });
    await this.pool.query(
      `INSERT INTO passkey_challenges (key, challenge, expires_at) VALUES ($1,$2, now() + interval '5 minutes')
       ON CONFLICT (key) DO UPDATE SET challenge=$2, expires_at=EXCLUDED.expires_at`,
      [key, opts.challenge],
    );
    return opts;
  }

  async verify(a: Account, key: string, body: RegistrationResponseJSON): Promise<boolean> {
    const r = await this.pool.query(`DELETE FROM passkey_challenges WHERE key=$1 AND expires_at > now() RETURNING challenge`, [key]);
    if (!r.rows[0]) return false;
    const v = await verifyRegistrationResponse({
      response: body, expectedChallenge: r.rows[0].challenge, expectedOrigin: this.rp.origin, expectedRPID: this.rp.id,
    });
    if (!v.verified || !v.registrationInfo) return false;
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    await this.pool.query(
      `INSERT INTO passkeys (credential_id, sub, public_key, counter, transports, device_type, backed_up) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [credential.id, a.sub, Buffer.from(credential.publicKey), credential.counter, JSON.stringify(credential.transports ?? []), credentialDeviceType, credentialBackedUp],
    );
    return true;
  }

  async list(sub: string) {
    const r = await this.pool.query(`SELECT credential_id, device_type, backed_up, created_at, last_used_at FROM passkeys WHERE sub=$1 AND status='active' ORDER BY created_at`, [sub]);
    return r.rows;
  }

  async activeCount(sub: string): Promise<number> {
    const r = await this.pool.query(`SELECT count(*)::int AS n FROM passkeys WHERE sub=$1 AND status='active'`, [sub]);
    return r.rows[0].n as number;
  }

  /** Soft revoke: the row stays as evidence, the credential can never assert again. Returns false when there is no ACTIVE credential of that person. */
  async revoke(sub: string, credentialId: string, reason: string): Promise<boolean> {
    const r = await this.pool.query(`UPDATE passkeys SET status='revoked', revoked_at=now(), revoked_reason=$3 WHERE sub=$1 AND credential_id=$2 AND status='active'`, [sub, credentialId, reason]);
    return (r.rowCount ?? 0) > 0;
  }

  async remove(sub: string, credentialId: string): Promise<boolean> {
    const r = await this.pool.query(`DELETE FROM passkeys WHERE sub=$1 AND credential_id=$2`, [sub, credentialId]);
    return (r.rowCount ?? 0) > 0;
  }

  /** WebAuthn assertion options. `sub` set = step-up for that user (allowCredentials); unset = discoverable-credential login. */
  async loginOptions(key: string, sub?: string): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const allow = sub
      ? (await this.pool.query(`SELECT credential_id, transports FROM passkeys WHERE sub=$1 AND status='active'`, [sub])).rows
          .map((r) => ({ id: r.credential_id as string, transports: (r.transports ?? undefined) as AuthenticatorTransport[] | undefined }))
      : undefined;
    const opts = await generateAuthenticationOptions({ rpID: this.rp.id, userVerification: 'preferred', allowCredentials: allow });
    await this.pool.query(
      `INSERT INTO passkey_challenges (key, challenge, expires_at) VALUES ($1,$2, now() + interval '5 minutes')
       ON CONFLICT (key) DO UPDATE SET challenge=$2, expires_at=EXCLUDED.expires_at`,
      [key, opts.challenge],
    );
    return opts;
  }

  /** Verifies an assertion against the stored public key (signature, origin, RP ID, counter). Challenge is single-use. Only an ACTIVE credential can assert. */
  async loginVerify(key: string, body: AuthenticationResponseJSON, expectSub?: string): Promise<PasskeyAssertion | undefined> {
    const ch = await this.pool.query(`DELETE FROM passkey_challenges WHERE key=$1 AND expires_at > now() RETURNING challenge`, [key]);
    if (!ch.rows[0]) return undefined;
    const cred = (await this.pool.query(
      `SELECT p.credential_id, p.sub, p.public_key, p.counter, p.transports FROM passkeys p JOIN accounts a ON a.sub=p.sub
        WHERE p.credential_id=$1 AND p.status='active' AND a.status='active' AND a.kind='person'`, [body.id])).rows[0];
    if (!cred || (expectSub && cred.sub !== expectSub)) return undefined;
    if (await this.failures(cred.credential_id) >= PASSKEY_FAIL_LIMIT) return undefined; // rate limit: refused without touching the key
    const fail = async (): Promise<undefined> => { await this.pool.query(`INSERT INTO passkey_attempts (key) VALUES ($1)`, [`cred:${cred.credential_id}`]); return undefined; };
    // A counter that did not move forward means two authenticators hold the same key (clone) or a replayed response: suspend the credential, tell the person.
    const presented = authenticatorDataCounter(body.response?.authenticatorData);
    if (presented !== undefined && isCounterRollback(Number(cred.counter), presented)) {
      await this.pool.query(`UPDATE passkeys SET status='suspended', revoked_at=now(), revoked_reason='counter_regression' WHERE credential_id=$1 AND status='active'`, [cred.credential_id]);
      try { await this.events.suspended?.(cred.sub, cred.credential_id, 'counter_regression'); } catch { /* never breaks the sign-in */ }
      return undefined;
    }
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: body, expectedChallenge: ch.rows[0].challenge, expectedOrigin: this.rp.origin, expectedRPID: this.rp.id,
        credential: { id: cred.credential_id, publicKey: new Uint8Array(cred.public_key), counter: Number(cred.counter), transports: cred.transports ?? undefined },
        requireUserVerification: false,
      });
    } catch { return fail(); }
    if (!v.verified) return fail();
    await this.pool.query(`UPDATE passkeys SET counter=$2, backed_up=$3, last_used_at=now() WHERE credential_id=$1`, [cred.credential_id, v.authenticationInfo.newCounter, v.authenticationInfo.credentialBackedUp]);
    return { sub: cred.sub, credentialId: cred.credential_id, userVerified: v.authenticationInfo.userVerified, backedUp: v.authenticationInfo.credentialBackedUp };
  }

  private async failures(credentialId: string): Promise<number> {
    const r = await this.pool.query(`SELECT count(*)::int AS n FROM passkey_attempts WHERE key=$1 AND at > now() - make_interval(secs => $2)`, [`cred:${credentialId}`, PASSKEY_FAIL_WINDOW_SECONDS]);
    return r.rows[0].n as number;
  }
}
