/**
 * Identity provider permission keys (IDP-06).
 * Adapted to Passport naming. Marketplace / Business super admins do NOT auto-get these.
 *
 * Grant path: explicit Passport role assignment to `identity_provider_steward`
 * (or a future fine-grained permission grant). Holding `marketplace_super_admin`
 * or `business_super_admin` alone must never imply these keys.
 */
export const IDENTITY_PROVIDER_PERMISSIONS = {
  /** Read provider config, capability matrix, health (non-secret). */
  VIEW: 'identity.provider.view',
  /** Edit multi-provider config scopes (secret refs only). */
  CONFIGURE: 'identity.provider.configure',
  /** Propose/apply operating-mode transitions (IDP-04). */
  MODE_TRANSITION: 'identity.provider.mode.transition',
  /** Plan migrations (dry-run / eligibility) — IDP-08 MigrationEngine. */
  MIGRATE_PLAN: 'identity.provider.migrate.plan',
  /** Apply migrations — founder-gated; never implied by product super-admin. Synthetic only until founder unlock. */
  MIGRATE_APPLY: 'identity.provider.migrate.apply',
  /** Execute rollback mode transitions / cohort rewind (IDP-11 planning hooks + IDP-04 modes). */
  ROLLBACK: 'identity.provider.rollback',
  /** Read provider health endpoints. */
  HEALTH_READ: 'identity.provider.health.read',
  /** Manage issuer+subject bindings to canonical Passport identities. */
  BINDING_MANAGE: 'identity.provider.binding.manage',
  /** Run recovery preflight / drills / administrative recovery (FINAL-GAP-07 / IDP-10 / IDP-L). */
  RECOVERY: 'identity.provider.recovery',
} as const;

export type IdentityProviderPermission =
  (typeof IDENTITY_PROVIDER_PERMISSIONS)[keyof typeof IDENTITY_PROVIDER_PERMISSIONS];

export const ALL_IDENTITY_PROVIDER_PERMISSIONS: readonly IdentityProviderPermission[] = Object.values(
  IDENTITY_PROVIDER_PERMISSIONS,
);

/** Passport roles that may receive identity.provider.* grants (not automatic). */
export const IDENTITY_PROVIDER_STEWARD_ROLES = [
  'identity_provider_steward',
  'super_admin',
  'platform_owner',
] as const;

/**
 * Roles that must NOT inherit identity.provider.* merely by holding the seat.
 * Control Center Marketplace / Business super admins stay out of IdP cutover.
 */
export const ROLES_WITHOUT_IMPLICIT_IDP_PROVIDER_PERMS = [
  'marketplace_super_admin',
  'business_super_admin',
  'ops_admin',
  'kiorly_admin',
  'kiorly_ops',
  'patient',
] as const;

/**
 * Returns true only when the principal has an explicit permission key or
 * an IdP steward role. Marketplace/Business super-admin alone is insufficient.
 */
export function hasIdentityProviderPermission(
  principal: { roles: string[]; permissions?: string[] },
  permission: IdentityProviderPermission,
): boolean {
  const perms = new Set(principal.permissions ?? []);
  if (perms.has(permission)) return true;

  const roles = new Set(principal.roles);
  const isSteward = IDENTITY_PROVIDER_STEWARD_ROLES.some((r) => roles.has(r));
  if (!isSteward) return false;

  // Steward / platform owner / Passport super_admin may hold the full set when
  // explicitly operating as IdP stewards. Product-only seats still fail above.
  return ALL_IDENTITY_PROVIDER_PERMISSIONS.includes(permission);
}

export function assertMarketplaceDoesNotAutoGetIdpPerms(): void {
  for (const role of ['marketplace_super_admin', 'business_super_admin'] as const) {
    const allowed = hasIdentityProviderPermission(
      { roles: [role] },
      IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY,
    );
    if (allowed) {
      throw new Error(`${role} must not auto-receive identity.provider.migrate.apply`);
    }
  }
}
