#!/usr/bin/env bash
# Build Kiorly Home for a hosted environment (test | pilot | prod) with every origin taken from the URL registry
# (_docs/registry/service-url-registry.yaml), never typed. Uses the KX_ENV=dev tier (dev-tier.ts): https only, no localhost, no dev panel.
#   scripts/build-for-env.sh test [outDir]        then: npm run check:bundle -w @kiorly/kiorly-home
# The product APIs are the products' own web hosts (each serves same-origin /api/*; the Clinic host routes /api/* to its API at the CDN).
# Passport token and workspaces calls use the same-origin /idp/* path (CDN behaviour idp_proxy in infra/tofu).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; app="$(cd "$here/.." && pwd)"; ws="$(cd "$app/../../.." && pwd)"
env_id="${1:?usage: build-for-env.sh <test|pilot|prod> [outDir]}"; out="${2:-$app/dist}"
reg="${KX_REGISTRY_VALIDATOR:-$ws/_docs/registry/validate-registry.mjs}"
emit="$(node "$reg" --emit env --env "$env_id")"
val() { printf '%s\n' "$emit" | awk -F'\t' -v s="$1" -v k="$2" '$1==s { split($2,a,"="); if (a[1]==k) { sub(/^[^=]*=/,"",$2); print $2; exit } }'; }
# The IdP origin and the patient web origin are read from the registry's own definitions (oidc.issuer_service, service kiorly.marketing), not from another service's env block.
reg_value() { node --input-type=module -e 'const m = await import(process.argv[1]); const r = m.load(process.env.KX_REGISTRY_FILE || undefined); const f = process.argv[2]; const h = f === "issuer" ? m.issuerFor(r, process.argv[3]) : m.hostOf(r, "kiorly.marketing", process.argv[3]); process.stdout.write(f === "issuer" ? (h ?? "") : (h ? `https://${h}` : ""));' "file://$reg" "$1" "$env_id"; }
issuer="$(reg_value issuer)"; home="$(val kiorly.app VITE_KIORLY_HOME_URL)"
clinic="$(val kiorly.clinics APP_WEB_URL)"; pharmacy="$(val kiorly.pharmacies WEB_APP_URL)"; lab="$(val kiorly.labs PUBLIC_BASE_URL)"
# Radiology / Dental are kx-test only today (registry envs: [test]); omit the tiles when the registry has no host.
radiology="$(val kiorly.radiology RM_PUBLIC_BASE_URL)"; dental="$(val kiorly.dental KD_CORS_ORIGINS)"
for v in issuer home clinic pharmacy lab; do [ -n "${!v}" ] || { echo "registry gave no value for $v in env $env_id" >&2; exit 65; }; done
patient="$(reg_value patient)"
cd "$app"
env KX_ENV=dev VITE_PASSPORT_ISSUER="$issuer" KX_HOME_ORIGIN="$home" \
  KX_PRODUCT_URL_CLINIC="$clinic" KX_PRODUCT_URL_PHARMACY="$pharmacy" KX_PRODUCT_URL_LAB="$lab" \
  ${radiology:+KX_PRODUCT_URL_RADIOLOGY="$radiology"} ${dental:+KX_PRODUCT_URL_DENTAL="$dental"} \
  KX_API_CLINIC="$clinic" KX_API_PHARMACY="$pharmacy" KX_API_LAB="$lab" \
  ${radiology:+KX_API_RADIOLOGY="$radiology"} ${dental:+KX_API_DENTAL="$dental"} \
  KX_PATIENT_URL="$patient" \
  npx vite build --mode production --outDir "$out" --emptyOutDir
echo "built $env_id: home=$home issuer=$issuer clinic=$clinic pharmacy=$pharmacy lab=$lab${radiology:+ radiology=$radiology}${dental:+ dental=$dental} -> $out"
