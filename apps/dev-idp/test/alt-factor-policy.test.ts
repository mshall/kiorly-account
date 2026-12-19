import { describe, it, expect } from 'vitest';
import { PURPOSE_RULES, alternativesFor, authenticatorDataCounter, enrolmentGate, freshAuthentication, isCounterRollback, revocationGate, type OtpPurpose } from '../src/alt-factor-policy.js';

describe('alt-factor policy (pure rules)', () => {
  it('(a, d, e) contact proof, recovery, accountless authorisation and privileged keep the code: never an alternative, whatever is registered or enabled', () => {
    for (const p of ['CONTACT_PROOF', 'RECOVERY', 'ACCOUNTLESS_AUTHORISATION', 'PRIVILEGED'] as OtpPurpose[]) {
      expect(PURPOSE_RULES[p].alternatives).toEqual([]);
      expect(alternativesFor(p, { flagOn: true, registered: ['passkey_uv', 'totp'] })).toEqual([]);
    }
  });
  it('(b) returning sign-in offers a registered passkey only; step-up offers a registered passkey or TOTP; nothing when the flag is off or nothing is registered', () => {
    expect(alternativesFor('SIGN_IN', { flagOn: true, registered: ['passkey_uv', 'totp'] })).toEqual(['passkey_uv']);
    expect(alternativesFor('STEP_UP', { flagOn: true, registered: ['totp'] })).toEqual(['totp']);
    expect(alternativesFor('STEP_UP', { flagOn: true, registered: ['passkey_uv', 'totp'] })).toEqual(['passkey_uv', 'totp']);
    expect(alternativesFor('STEP_UP', { flagOn: false, registered: ['passkey_uv', 'totp'] })).toEqual([]);
    expect(alternativesFor('STEP_UP', { flagOn: true, registered: [] })).toEqual([]);
  });
  it('(c) enrolment gate: fresh sign-in for a first factor; the existing factor (fresh step-up) for any further one; stale or missing proof refused', () => {
    expect(enrolmentGate({ hasSecondFactor: false, freshAuth: true, freshStepUp: false })).toBe('ok');
    expect(enrolmentGate({ hasSecondFactor: false, freshAuth: false, freshStepUp: false })).toBe('fresh_auth_required');
    expect(enrolmentGate({ hasSecondFactor: true, freshAuth: true, freshStepUp: false })).toBe('step_up_required');
    expect(enrolmentGate({ hasSecondFactor: true, freshAuth: true, freshStepUp: true })).toBe('ok');
    expect(revocationGate({ freshAuth: false })).toBe('fresh_auth_required');
    expect(revocationGate({ freshAuth: true })).toBe('ok');
  });
  it('fresh authentication: inside the window, not in the future beyond skew, finite and positive', () => {
    expect(freshAuthentication({ authTime: 1000 }, 300, 1200)).toBe(true);
    expect(freshAuthentication({ authTime: 1000 }, 300, 1301)).toBe(false);
    expect(freshAuthentication({ authTime: 1100 }, 300, 1000)).toBe(false);
    expect(freshAuthentication({ authTime: 1030 }, 300, 1000)).toBe(true);
    expect(freshAuthentication({}, 300, 1000)).toBe(false);
    expect(freshAuthentication({ authTime: Number.NaN }, 300, 1000)).toBe(false);
    expect(freshAuthentication({ authTime: -5 }, 300, 1000)).toBe(false);
  });
  it('counter rollback: not moving forward is a rollback unless the authenticator never counts (0 and 0)', () => {
    expect(isCounterRollback(5, 6)).toBe(false);
    expect(isCounterRollback(5, 5)).toBe(true);
    expect(isCounterRollback(5, 3)).toBe(true);
    expect(isCounterRollback(5, 0)).toBe(true);
    expect(isCounterRollback(0, 0)).toBe(false);
    expect(isCounterRollback(0, 1)).toBe(false);
  });
  it('reads the signature counter from authenticatorData, and refuses a short buffer', () => {
    const b = Buffer.alloc(37); b.writeUInt32BE(4242, 33);
    expect(authenticatorDataCounter(b.toString('base64url'))).toBe(4242);
    expect(authenticatorDataCounter(Buffer.alloc(10).toString('base64url'))).toBeUndefined();
    expect(authenticatorDataCounter(undefined)).toBeUndefined();
  });
});
