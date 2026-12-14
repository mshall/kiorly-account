# Isolated Keycloak (qualification only)

**Not** production cutover. Used for CLOSE-016 synthetic rehearsal with `KEYCLOAK_ONLY` in non-prod scopes.

```bash
docker compose up -d
```

Import realm `kiorly-qualification` (see `realm-kiorly-qualification.json`). Service account client `idp-migration-admin` must set `clientSecretRef` in provider config drafts — never paste secrets into Marketplace payloads.

See [Docs/IDP_REGIONAL_QUALIFICATION.md](../../Docs/IDP_REGIONAL_QUALIFICATION.md).