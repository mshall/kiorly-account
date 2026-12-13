import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script
import { parseHolders, planMode, planSeatUpdate, seatUsers } from "../scripts/apply-control-center-holders.mjs";

const support = { email: "admin.support@kiorly.com", name: "Support Seat", roles: ["support"], emailVerified: true };

describe("apply-control-center-holders safety", () => {
  it("refuses an undeclared environment and any non-update run on pilot/production", () => {
    expect(() => planMode(["--user-pool-id", "x"], {})).toThrow(/declare/);
    expect(() => planMode(["--user-pool-id", "x"], { KIORLY_ENV: "pilot" })).toThrow(/update-existing-only/);
    expect(() => planMode(["--user-pool-id", "x"], { KIORLY_ENV: "prod" })).toThrow(/update-existing-only/);
    expect(planMode(["--user-pool-id", "x"], { KIORLY_ENV: "staging" })).toMatchObject({ mode: "seed" });
  });

  it("pilot/production need a holders file and default to dry-run until --apply", () => {
    expect(() => planMode(["--update-existing-only"], { KIORLY_ENV: "pilot" })).toThrow(/holders-file/);
    expect(planMode(["--update-existing-only", "--holders-file", "h.json"], { KIORLY_ENV: "prod" })).toMatchObject({ mode: "update", prod: true, dryRun: true });
    expect(planMode(["--update-existing-only", "--holders-file", "h.json", "--apply"], { KIORLY_ENV: "prod" })).toMatchObject({ dryRun: false });
    expect(planMode(["--update-existing-only"], { KIORLY_ENV: "staging" })).toMatchObject({ mode: "update", prod: false, dryRun: false });
    expect(planMode(["--update-existing-only", "--dry-run"], { KIORLY_ENV: "staging" })).toMatchObject({ dryRun: true });
  });

  it("merges roles instead of replacing them, never overwrites the name or a different e-mail", () => {
    const p = planSeatUpdate(support, { "custom:kx_roles": "patient,owner", name: "Real Person", email: "real@example.com", email_verified: "true" });
    expect(p.attrs).toEqual({ "custom:kx_roles": "owner,support" });
    expect(p.notes[0]).toMatch(/email kept/);
    const forced = planSeatUpdate(support, { "custom:kx_roles": "support", name: "Real Person", email: "real@example.com" }, { forceEmail: true });
    expect(forced.attrs).toEqual({ email: "admin.support@kiorly.com", email_verified: "false" });
  });

  it("is a no-op for a holder already in place and never marks an e-mail verified in production", () => {
    expect(planSeatUpdate(support, { "custom:kx_roles": "support", name: "x", email: "admin.support@kiorly.com" }).attrs).toEqual({});
    expect(planSeatUpdate(support, { "custom:kx_roles": "patient" }, { prod: true }).attrs).toEqual({
      "custom:kx_roles": "support", name: "Support Seat", email: "admin.support@kiorly.com", email_verified: "false",
    });
  });

  it("refuses a Marketplace + Business mix without break-glass", () => {
    const biz = { email: "admin.business.ops@kiorly.com", name: "B", roles: ["kiorly_ops"] };
    expect(planSeatUpdate(biz, { "custom:kx_roles": "support" })).toMatchObject({ skip: "mixed_roles" });
    expect(planSeatUpdate(biz, { "custom:kx_roles": "platform_owner,super_admin" }).attrs?.["custom:kx_roles"]).toBe("platform_owner,super_admin,kiorly_ops");
  });

  it("holders file only accepts known seats and E.164 phones", () => {
    const seats = seatUsers();
    expect(seats.some((s: { email: string }) => s.email === "shall@kiorly.com")).toBe(true);
    expect(parseHolders({ "Admin.Support@kiorly.com": "+201234567890" }, seats).get("admin.support@kiorly.com")).toBe("+201234567890");
    expect(() => parseHolders({ "someone@kiorly.com": "+201234567890" }, seats)).toThrow(/unknown seat/);
    expect(() => parseHolders({ "admin.support@kiorly.com": "0123" }, seats)).toThrow(/E.164/);
    expect(() => parseHolders([], seats)).toThrow(/JSON object/);
  });
});
