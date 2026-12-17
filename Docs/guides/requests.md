# Requests to other owners (no product code was changed)

1. KFB-CORE: conform `tools/guides/kfb-lib.mjs` field names and the matrix schema (`matrix/feature-guide-matrix.json`, `schema: KFB-CORE-interim-1`) once `kfb/core` is pushed.
2. Passport and Clinic UI gates use role words and ad-hoc checks, not named permission keys. The matrix records the predicate as prose; real permission keys are needed to fill `permissionPredicate`.
3. Passport: the invitation notice says "Invitation sent by mock WhatsApp." The wording is shown to real users in non-mock builds; please confirm the intended text.
4. Marketplace `/apply`: fr and es strings are missing (ar, en only). Also missing in Business mobile fr/es: some desk-pay held keys.
5. Placement: guides live under `Docs/guides/<area>/`; confirm this is the agreed location for the in-product help loader.
6. Business mobile worktree has no installed dependencies; a native iOS build (dev client or EAS simulator build) is required before any native capture.
7. `npm run test:unit` for Business mobile (jest) could not run here (no `node_modules`); the guide gate `node tools/guides/check.mjs` runs standalone and passes.
