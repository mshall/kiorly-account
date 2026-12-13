#!/usr/bin/env node
/**
 * Apply Control Center Passport holders (founder seats) into Cognito.
 *
 * Staging / test (DEMO_SEED_ALLOWED=true, declared non-prod env, no --update-existing-only):
 *   Delegates to seed-cognito-demo.mjs so every seed-users.json persona (including shall@ / admin.*@kiorly.com) lands with custom:kx_roles.
 *
 * --update-existing-only (required for pilot / production):
 *   Only UPDATES existing Cognito users; never creates one. Safety rules (13 Dec 2026):
 *   - custom:kx_roles is MERGED (existing roles kept, seat roles added); a Marketplace + Business mix without break-glass is refused per seat.
 *   - `name` is never overwritten when the user already has one; `email_verified` is never downgraded; an existing different e-mail is
 *     never replaced (identity mismatch) unless --force-email.
 *   - Pilot / production: seat phones come ONLY from --holders-file <json> ({ "<seat e-mail>": "+E164", ... }, kept outside git: the
 *     synthetic +2010000091xx seed numbers may belong to strangers in a real pool), and nothing is written without --apply (dry-run default).
 *   - Non-production: the pool must not look like production (name / Env tag).
 *
 *   DEMO_SEED_ALLOWED=true KIORLY_ENV=staging node scripts/apply-control-center-holders.mjs --user-pool-id <id>
 *   KIORLY_ENV=staging node scripts/apply-control-center-holders.mjs --user-pool-id <id> --update-existing-only [--dry-run]
 *   KIORLY_ENV=pilot   node scripts/apply-control-center-holders.mjs --user-pool-id <id> --update-existing-only --holders-file ~/cc-holders.json [--apply]
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertPoolAllowed } from "./seed-cognito-demo.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PROD = new Set(["prod", "production", "prd", "live", "pilot"]);
export const SEAT_ROLES = new Set([
  "platform_owner", "super_admin", "marketplace_super_admin", "business_super_admin", "ops_admin",
  "finance", "support", "growth_admin", "marketing", "sales", "legal", "hr", "pricing_publisher",
  "kiorly_ops", "kiorly_admin", "kiorly_marketing", "kiorly_sales", "kiorly_finance", "kiorly_legal", "kiorly_hr", "kiorly_support",
]);
const MARKETPLACE = new Set(["ops_admin", "marketplace_super_admin", "finance", "support", "growth_admin", "marketing", "sales", "legal", "hr", "pricing_publisher"]);
const BUSINESS = new Set(["business_super_admin", "kiorly_ops", "kiorly_admin", "kiorly_marketing", "kiorly_sales", "kiorly_finance", "kiorly_legal", "kiorly_hr", "kiorly_support"]);
const BREAK_GLASS = new Set(["platform_owner", "super_admin"]);
const E164 = /^\+[1-9]\d{7,14}$/;

export function envTagOf(env = process.env) {
  return (env.KIORLY_ENV || env.KIOREX_ENV || env.ENV_TAG || "").trim().toLowerCase();
}

/** Seat catalogue from config/seed-users.json: @kiorly.com work e-mails holding a Control Center role. */
export function seatUsers(file = join(root, "config", "seed-users.json")) {
  const users = JSON.parse(readFileSync(file, "utf8")).users;
  return users.filter((u) => u.email && String(u.email).toLowerCase().endsWith("@kiorly.com") && Array.isArray(u.roles) && u.roles.some((r) => SEAT_ROLES.has(r)));
}

/** Decides the run mode from the arguments and the environment; throws on an unsafe combination. */
export function planMode(args, env = process.env) {
  const envTag = envTagOf(env);
  const updateOnly = args.includes("--update-existing-only");
  const prod = PROD.has(envTag);
  if (!envTag) throw new Error("Refusing: declare the environment (KIORLY_ENV=staging|pilot|prod)");
  if (prod && !updateOnly) throw new Error(`Refusing: ${envTag} only supports --update-existing-only`);
  if (!updateOnly) return { mode: "seed", envTag, prod };
  const holdersIdx = args.indexOf("--holders-file");
  const holdersFile = holdersIdx >= 0 ? args[holdersIdx + 1] : undefined;
  if (prod && !holdersFile) throw new Error("Refusing: pilot/production needs --holders-file <json> with the real holders' phones (never the synthetic seed numbers)");
  const apply = prod ? args.includes("--apply") : !args.includes("--dry-run");
  return { mode: "update", envTag, prod, holdersFile, dryRun: !apply, forceEmail: args.includes("--force-email") };
}

/** { "<seat e-mail>": "+E164" } → validated map (lower-cased e-mails, E.164 phones, known seats only). */
export function parseHolders(json, seats) {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("holders file must be a JSON object { \"<seat e-mail>\": \"+E164\" }");
  const known = new Set(seats.map((s) => String(s.email).toLowerCase()));
  const out = new Map();
  for (const [k, v] of Object.entries(json)) {
    const email = k.trim().toLowerCase();
    if (!known.has(email)) throw new Error(`holders file: unknown seat ${email}`);
    if (typeof v !== "string" || !E164.test(v.trim())) throw new Error(`holders file: ${email} needs an E.164 phone`);
    out.set(email, v.trim());
  }
  return out;
}

const splitRoles = (s) => String(s ?? "").split(",").map((r) => r.trim()).filter(Boolean);

/**
 * Pure: the attribute update for one existing Cognito user taking a seat. Returns { skip } with a reason, or { attrs, notes } (attrs may be empty
 * when nothing changes).
 */
export function planSeatUpdate(seat, existingAttrs, { forceEmail = false, prod = false } = {}) {
  const a = existingAttrs ?? {};
  const current = splitRoles(a["custom:kx_roles"]);
  const roles = [...new Set([...current.filter((r) => r !== "patient"), ...seat.roles])];
  if (roles.some((r) => MARKETPLACE.has(r)) && roles.some((r) => BUSINESS.has(r)) && !roles.some((r) => BREAK_GLASS.has(r))) {
    return { skip: "mixed_roles", detail: roles };
  }
  const attrs = {}; const notes = [];
  if (roles.join(",") !== current.join(",")) attrs["custom:kx_roles"] = roles.join(",");
  if (!a.name && seat.name) attrs.name = seat.name;
  const seatEmail = String(seat.email).toLowerCase();
  const curEmail = String(a.email ?? "").toLowerCase();
  if (!curEmail) {
    attrs.email = seatEmail;
    attrs.email_verified = !prod && seat.emailVerified === true ? "true" : "false";
  } else if (curEmail !== seatEmail) {
    if (forceEmail) { attrs.email = seatEmail; attrs.email_verified = "false"; notes.push(`email replaced (was ${curEmail})`); }
    else notes.push(`email kept (${curEmail} differs from seat ${seatEmail}; --force-email to replace)`);
  }
  return { attrs, notes };
}

async function main(args) {
  const m = planMode(args);
  if (m.mode === "seed") {
    console.log(`[cc-holders] non-prod (${m.envTag}): running full Cognito demo seed (includes Control Center seats)`);
    const r = spawnSync(process.execPath, [join(root, "scripts", "seed-cognito-demo.mjs"), ...args], {
      stdio: "inherit",
      env: { ...process.env, DEMO_SEED_ALLOWED: process.env.DEMO_SEED_ALLOWED || "true" },
    });
    process.exit(r.status ?? 1);
  }
  const poolIdx = args.indexOf("--user-pool-id");
  if (poolIdx < 0 || !args[poolIdx + 1]) throw new Error("Usage: --user-pool-id <id> [--region eu-central-1] --update-existing-only [--holders-file f.json] [--apply|--dry-run] [--force-email]");
  const userPoolId = args[poolIdx + 1];
  const regionIdx = args.indexOf("--region");
  const region = regionIdx >= 0 ? args[regionIdx + 1] : (process.env.AWS_REGION || "eu-central-1");
  const profileIdx = args.indexOf("--profile");
  const profile = profileIdx >= 0 ? args[profileIdx + 1] : undefined;
  const { createCognitoAdapter } = await import("./adapters/cognito-adapter.mjs");
  const adapter = await createCognitoAdapter({ region, profile });
  const pool = await adapter.describePool(userPoolId);
  if (!m.prod) assertPoolAllowed(pool);
  const seats = seatUsers();
  const holders = m.holdersFile ? parseHolders(JSON.parse(readFileSync(resolve(m.holdersFile), "utf8")), seats) : null;
  console.log(`[cc-holders] ${m.dryRun ? "DRY-RUN" : "APPLY"} env=${m.envTag} pool=${pool.name} (${userPoolId}) seats=${holders ? holders.size : seats.length}`);
  let updated = 0; let unchanged = 0; let missing = 0; let skipped = 0;
  for (const seat of seats) {
    const email = String(seat.email).toLowerCase();
    const phone = holders ? holders.get(email) : seat.phone;
    if (!phone) continue;
    const existing = await adapter.getUser(userPoolId, phone);
    const masked = `${phone.slice(0, 5)}***${phone.slice(-2)}`;
    if (!existing) { console.warn(`[cc-holders] missing Cognito user for ${email} (${masked}): the person signs in once first, then re-run`); missing += 1; continue; }
    const plan = planSeatUpdate(seat, existing.attributes, { forceEmail: m.forceEmail, prod: m.prod });
    if (plan.skip) { console.warn(`[cc-holders] SKIP ${email} (${masked}): ${plan.skip} ${JSON.stringify(plan.detail ?? "")}`); skipped += 1; continue; }
    for (const n of plan.notes) console.warn(`[cc-holders] ${email}: ${n}`);
    if (!Object.keys(plan.attrs).length) { unchanged += 1; continue; }
    if (m.dryRun) console.log(`[dry-run] update ${email} (${masked}) ${JSON.stringify(plan.attrs)}`);
    else { await adapter.updateAttributes(userPoolId, phone, plan.attrs); console.log(`[cc-holders] updated ${email} (${masked}) ${Object.keys(plan.attrs).join(",")}`); }
    updated += 1;
  }
  console.log(`[cc-holders] done ${m.dryRun ? "would-update" : "updated"}=${updated} unchanged=${unchanged} missing=${missing} skipped=${skipped} env=${m.envTag}`);
  if (m.dryRun && m.prod) console.log("[cc-holders] nothing written: re-run with --apply after reviewing the plan");
  if ((missing || skipped) && m.prod) process.exitCode = 3;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(2); });
}
