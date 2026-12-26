/**
 * Alternative second factors (passkey with user verification, TOTP) next to one-time codes sent by SMS, WhatsApp or e-mail (founder request 19 Dec 2026).
 *
 * Pure rules, no I/O, so the decisions are unit tested and every surface that offers an alternative reads the SAME table.
 *
 *  a) A code proves that a person controls a phone number or an address. A passkey proves a key, not the contact: contact proof and recovery keep the code.
 *  b) A returning person signing in or stepping up may use a registered passkey (user verification required) or TOTP as an equal-or-stronger alternative.
 *  c) Adding or removing a factor needs fresh authentication; once the person has a second factor, adding another needs that factor (fresh step-up),
 *     so a stolen phone number or a stolen token alone cannot plant a factor. Every change notifies the person.
 *  d) Recovery stays on the code path: an alternative is never a way around it, and never the only way back in.
 *  e) Privileged staff keep the required MFA (policy in mfa-policy.ts); nothing here lowers it.
 */

export type OtpPurpose = 'CONTACT_PROOF' | 'SIGN_IN' | 'STEP_UP' | 'RECOVERY' | 'ACCOUNTLESS_AUTHORISATION' | 'PRIVILEGED';
export type AltFactor = 'passkey_uv' | 'totp';

export interface PurposeRule {
  /** Factors a returning person may use instead of waiting for a code. Empty = the code stays. */
  alternatives: readonly AltFactor[];
  why: string;
}

export const PURPOSE_RULES: Readonly<Record<OtpPurpose, PurposeRule>> = {
  CONTACT_PROOF: { alternatives: [], why: 'Proof that the person controls this phone number or address; a key does not prove the contact.' },
  SIGN_IN: { alternatives: ['passkey_uv'], why: 'Returning person with a registered passkey; TOTP as a first factor needs an enumeration-safe design and is not offered yet.' },
  STEP_UP: { alternatives: ['passkey_uv', 'totp'], why: 'Both are possession plus a second element and are not exposed to SIM swap or message interception.' },
  RECOVERY: { alternatives: [], why: 'Recovery must not be weaker than the code, and a lost device is the reason it exists.' },
  ACCOUNTLESS_AUTHORISATION: { alternatives: [], why: 'The recipient has no account and nothing registered to use instead.' },
  PRIVILEGED: { alternatives: [], why: 'Privileged roles keep the required MFA exactly as configured; this table never changes it.' },
};

/** The alternatives on offer for a purpose. Nothing is offered unless the surface flag is on AND the person already registered the factor (never for a first-time contact). */
export function alternativesFor(purpose: OtpPurpose, ctx: { flagOn: boolean; registered: readonly AltFactor[] }): AltFactor[] {
  if (!ctx.flagOn) return [];
  return PURPOSE_RULES[purpose].alternatives.filter((f) => ctx.registered.includes(f));
}

/** The codes (and sign-in) stay available whatever is registered: an alternative never removes the code path. */
export function codeStaysAvailable(_purpose: OtpPurpose): true { return true; }

const SKEW_S = 60;

/** The person authenticated (with any factor) recently: `auth_time` in epoch seconds, not older than the window, not in the future beyond the skew. */
export function freshAuthentication(c: { authTime?: number }, freshnessSeconds: number, nowSeconds: number): boolean {
  if (typeof c.authTime !== 'number' || !Number.isFinite(c.authTime) || c.authTime <= 0) return false;
  const age = nowSeconds - c.authTime;
  return age <= freshnessSeconds && age >= -SKEW_S;
}

export type EnrolmentVerdict = 'ok' | 'fresh_auth_required' | 'step_up_required';

/**
 * Who may add or remove a passkey. A person with no second factor yet proves themselves with a fresh sign-in (the code they just used).
 * A person who already has TOTP or a passkey must present a FRESH step-up (acr mfa) so a code alone cannot add a new factor.
 */
export function enrolmentGate(o: { hasSecondFactor: boolean; freshAuth: boolean; freshStepUp: boolean }): EnrolmentVerdict {
  if (o.hasSecondFactor) return o.freshStepUp ? 'ok' : 'step_up_required';
  return o.freshAuth ? 'ok' : 'fresh_auth_required';
}

/**
 * Revocation reduces what an attacker can use against the person, and the person may have lost the device: it needs fresh authentication of any kind,
 * never the passkey being revoked.
 */
export function revocationGate(o: { freshAuth: boolean }): 'ok' | 'fresh_auth_required' {
  return o.freshAuth ? 'ok' : 'fresh_auth_required';
}

/** Signature counter that did not move forward. A counter that is 0 on both sides belongs to an authenticator that does not count and is not a rollback. */
export function isCounterRollback(stored: number, presented: number): boolean {
  if (!Number.isFinite(stored) || !Number.isFinite(presented)) return false;
  if (stored <= 0 && presented <= 0) return false;
  return presented <= stored;
}

/** Signature counter (bytes 33..36, big endian) of a base64url authenticatorData, or undefined when it is too short to hold one. */
export function authenticatorDataCounter(authenticatorDataB64u: string | undefined): number | undefined {
  if (typeof authenticatorDataB64u !== 'string') return undefined;
  const b = Buffer.from(authenticatorDataB64u, 'base64url');
  return b.length >= 37 ? b.readUInt32BE(33) : undefined;
}

export type PhoneChangeVerdict = 'ok' | 'step_up_required' | 'current_code_required';

/**
 * Who may start (and finish) a change of the sign-in phone number. The identity key moves, so the CURRENT identity must prove itself again:
 * an account with a second factor (TOTP or passkey) or a required-MFA role needs a FRESH step-up (acr mfa; the passkey path already demands user verification);
 * an account with no second factor and no MFA requirement proves it still holds the current number with a code sent to it (`current_code_required`).
 * A required-MFA account that has no factor yet is told step_up_required and must enrol first: nothing here is a way around MFA.
 */
export function phoneChangeGate(o: { hasSecondFactor: boolean; mfaRequired: boolean; freshStepUp: boolean }): PhoneChangeVerdict {
  if (o.hasSecondFactor || o.mfaRequired) return o.freshStepUp ? 'ok' : 'step_up_required';
  return 'current_code_required';
}
