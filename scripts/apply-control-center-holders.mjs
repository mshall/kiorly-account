#!/usr/bin/env node
/**
 * Apply Control Center Passport holders (founder seats) into Cognito.
 *
 * Staging / test (DEMO_SEED_ALLOWED=true, non-prod env):
 *   Delegates to seed-cognito-demo.mjs so every seed-users.json persona (including
 *   shall@ / admin.*@kiorly.com) lands with custom:kx_roles.
 *
 * Pilot / production:
 *   Demo seed refuses production pools. This script only UPDATES attributes on
 *   existing Cognito users matched by phone from the Control Center seat catalog
 *   (config/seed-users.json emails ending @kiorly.com with CC roles). It never
 *   creates synthetic +2010000091xx users in production.
 *
 *   DEMO_SEED_ALLOWED=true KIORLY_ENV=staging node scripts/apply-control-center-holders.mjs --user-pool-id <id>
 *   KIORLY_ENV=pilot node scripts/apply-control-center-holders.mjs --user-pool-id <id> --update-existing-only
 *   KIORLY_ENV=prod  node scripts/apply-control-center-holders.mjs --user-pool-id <id> --update-existing-only
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const updateOnly = args.includes("--update-existing-only");
const envTag = (process.env.KIORLY_ENV || process.env.KIOREX_ENV || process.env.ENV_TAG || "").trim().toLowerCase();
const PROD = new Set(["prod", "production", "prd", "live", "pilot"]);

function seatUsers() {
  const users = JSON.parse(readFileSync(join(root, "config", "seed-users.json"), "utf8")).users;
  return users.filter((u) => u.email && String(u.email).toLowerCase().endsWith("@kiorly.com")
    && Array.isArray(u.roles) && u.roles.some((r) =>
      ["platform_owner", "super_admin", "marketplace_super_admin", "business_super_admin", "ops_admin",
        "finance", "support", "growth_admin", "marketing", "sales", "legal", "hr", "pricing_publisher",
        "kiorly_ops", "kiorly_admin", "kiorly_marketing", "kiorly_sales", "kiorly_finance", "kiorly_legal",
        "kiorly_hr", "kiorly_support"].includes(r)));
}

if (!updateOnly && !PROD.has(envTag)) {
  console.log(`[cc-holders] non-prod (${envTag || "unset"}): running full Cognito demo seed (includes Control Center seats)`);
  const r = spawnSync(process.execPath, [join(root, "scripts", "seed-cognito-demo.mjs"), ...args.filter((a) => a !== "--update-existing-only")], {
    stdio: "inherit",
    env: { ...process.env, DEMO_SEED_ALLOWED: process.env.DEMO_SEED_ALLOWED || "true" },
  });
  process.exit(r.status ?? 1);
}

// Pilot/prod: update-existing-only path via the Cognito adapter
const { createCognitoAdapter } = await import("./adapters/cognito-adapter.mjs");
const poolIdx = args.indexOf("--user-pool-id");
if (poolIdx < 0 || !args[poolIdx + 1]) {
  console.error("Usage: --user-pool-id <id> [--region eu-central-1] [--update-existing-only]");
  process.exit(2);
}
const userPoolId = args[poolIdx + 1];
const regionIdx = args.indexOf("--region");
const region = regionIdx >= 0 ? args[regionIdx + 1] : (process.env.AWS_REGION || "eu-central-1");
const dryRun = args.includes("--dry-run");
const adapter = createCognitoAdapter({ region });
const seats = seatUsers();
let updated = 0; let missing = 0;
for (const u of seats) {
  const existing = await adapter.getUser(userPoolId, u.phone);
  if (!existing) {
    console.warn(`[cc-holders] missing Cognito user for seat ${u.email} (${u.phone}) — create the real person first, then re-run`);
    missing += 1;
    continue;
  }
  const attrs = {
    name: u.name,
    locale: u.locale ?? "en",
    "custom:kx_roles": (u.roles ?? []).join(","),
  };
  if (u.email) {
    attrs.email = String(u.email).toLowerCase();
    attrs.email_verified = u.emailVerified === true ? "true" : "false";
  }
  if (dryRun) {
    console.log(`[dry-run] update ${u.phone} ${u.email} roles=${attrs["custom:kx_roles"]}`);
  } else {
    await adapter.updateAttributes(userPoolId, u.phone, attrs);
    console.log(`[cc-holders] updated ${u.email} (${u.phone})`);
  }
  updated += 1;
}
console.log(`[cc-holders] done updated=${updated} missing=${missing} env=${envTag || "unset"}`);
if (missing && PROD.has(envTag)) process.exitCode = 3;
