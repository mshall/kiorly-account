# French and Spanish (programme KIORLY_I18N_FR_ES, W2-AC-PASSPORT and W2-AC-KC)

Status labels: BUILT, FIXTURE_TESTED (unit and harness tests), UNVERIFIED (not run against a live Keycloak or a browser).
Everything is TEST only. fr and es stay hidden behind `KX_FLAG_PLATFORM_I18N_FR` / `_ES` (server, default OFF) and `VITE_KX_FLAG_PLATFORM_I18N_FR` / `_ES` (Home build). Keycloak cutover stays OFF.

## What changed
- `packages/locale` (`@kiorly/locale`): one shared model on top of `@kiorly/contracts` 1.91.0. Profile language validator (ar|en|fr|es, normalises fr-FR, es-419, en-GB and so on), preference resolution (url, account, device, browser, market, platform), guest-choice conflict rule, device-scoped sign-out clearing, redirect safety and locale hints (no open redirect, idempotent hint, loop guard), critical-key rule.
- Passport UI: catalogues in `apps/passport-ui/src/i18n/{fr,es}` (759 runtime keys each plus 51 held). Four-autonym language menu (no flags) in `lang-menu.tsx`.
- Dev IdP: `PATCH /api/account` accepts the four languages, answers `locale_not_available` when a flag is OFF and `invalid_locale` for unknown values. Old clients (no `x-kiorly-i18n: 1` header) always receive `ar|en`; `locale_full` and `communication_locale` are additive. Message language stays ar|en until reviewed templates exist.
- Kiorly Home: four-language catalogue and menu; `kh.lang` and `kx-lang` unify into the shared device record without losing a saved value.
- `packages/otp-sender`: all 14 OTP error codes in ar, en, fr, es (codes are stable, text is display only, never contains the code value).
- Keycloak: `supportedLocales` ar,en,fr,es on the three realms and the isolated qualification realm; Kiorly login theme `identity/keycloak/themes/kiorly` mounted by both compose files.

## Held for native review (NEEDS_NATIVE_REVIEW)
Passport: 51 keys (`nav.privacy`, `draft.*`, guardian, majority, consent and deletion wording), in `i18n/{fr,es}/held.ts`, never merged into a runtime dictionary; people see the English source. Keycloak: `kiorlyRecoveryTitle`, `kiorlyRecoveryBody`, `kiorlyTermsNotice`, `kiorlyPrivacyNotice` in `themes/kiorly/login/held/`. All other fr and es text is MACHINE_DRAFT.

## Vendor-managed Keycloak UI
See `identity/keycloak/i18n-exceptions.json`. Stock Keycloak strings (login forms, required actions, WebAuthn dialogs, error pages, selector widget) are not claimed in four languages; fallback is Keycloak's own bundle resolution, then English. Not verified against a running Keycloak (UNVERIFIED).

## Known gaps
- Server-rendered IdP pages (`apps/dev-idp/src/views.ts`) are still ar|en. Switching there cannot keep a typed draft because personal data must not travel in URLs.
- SCIM locale parsing is unchanged.
- Keycloak stock override key names were not checked against the 26.8.2 distribution.
