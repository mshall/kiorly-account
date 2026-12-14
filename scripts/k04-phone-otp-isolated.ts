#!/usr/bin/env npx tsx
/**
 * FINAL-SEC-04 / IDP-B K04 — isolated Passport-mediated Keycloak phone OTP runner.
 *
 * Synthetic delivery only. Does not activate shared-env Keycloak consumers.
 * Writes evidence JSON (no OTP values / secrets). Exit 0 on PASS.
 *
 * Usage: npx tsx scripts/k04-phone-otp-isolated.ts [--out path]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runKeycloakPhoneOtpE2EJourney } from '../packages/idp-provider/src/journeys/keycloak-phone-otp-e2e.js';
import { KEYCLOAK_PHONE_OTP_SPI_PACKAGING } from '../packages/otp-sender/src/keycloak-spi-contract.js';

async function main(): Promise<void> {
  const outArg = process.argv.indexOf('--out');
  const outPath =
    outArg >= 0 && process.argv[outArg + 1]
      ? process.argv[outArg + 1]
      : join(process.cwd(), '.seed', 'k04-phone-otp-isolated.json');

  const cases = [
    { id: 'eg-local', phone: '01000000001', locale: 'ar' as const },
    { id: 'eg-e164', phone: '+201000000002', locale: 'en' as const },
    { id: 'ae-e164', phone: '+971501234567', locale: 'en' as const, defaultCountryCallingCode: '971' },
  ];

  const runs = [];
  for (const c of cases) {
    const result = await runKeycloakPhoneOtpE2EJourney({
      phone: c.phone,
      locale: c.locale,
      defaultCountryCallingCode: c.defaultCountryCallingCode,
      clientId: 'kiorly-home',
      evidenceLabel: 'LOCAL_ISOLATED_RUN',
    });
    // Strip tokens/tickets from durable evidence — keep step outcomes only.
    runs.push({
      id: c.id,
      ok: result.ok,
      phoneE164: result.phoneE164,
      canonicalSub: result.canonicalSub,
      keycloakSubject: result.keycloakSubject,
      passportSessionSid: result.passportSessionSid,
      productClientId: result.productClientId,
      steps: result.steps,
      blockedFounder: result.blockedFounder,
      summary: result.summary,
    });
  }

  const allOk = runs.every((r) => r.ok);
  const evidence = {
    schemaVersion: 1,
    caseId: 'K04',
    track: 'IDP-B',
    updated: new Date().toISOString(),
    result: allOk ? 'PASS' : 'FAIL',
    evidenceLabel: 'LOCAL_ISOLATED_RUN',
    authoritativePath: KEYCLOAK_PHONE_OTP_SPI_PACKAGING.authoritativePath,
    javaSpiProvidesRuntimeAuth: KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiProvidesRuntimeAuth,
    delivery: 'synthetic',
    liveMessaging: 'BLOCKED_FOUNDER',
    productionKeycloakInfra: 'BLOCKED_FOUNDER',
    packaging: KEYCLOAK_PHONE_OTP_SPI_PACKAGING,
    runs,
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  // eslint-disable-next-line no-console
  console.log(
    JSON.stringify({
      ok: allOk,
      out: outPath,
      result: evidence.result,
      authoritativePath: evidence.authoritativePath,
      runs: runs.length,
    }),
  );
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(2);
});
