export const DEV_ONLY_BANNER = `
################################################################################
#                                                                              #
#   KIORLY ACCOUNT  -  DEV IDP  -  LOCAL DEVELOPMENT AND E2E TESTS ONLY        #
#                                                                              #
#   This server accepts a fixed OTP (000000) for seeded numbers, logs OTPs to  #
#   the console and uses throwaway keys + cookie secrets.                      #
#   It MUST NEVER run in production. Production uses the managed IdP           #
#   (see Docs/IDP_SCORECARD.md and the Cognito tofu stack).                    #
#                                                                              #
################################################################################
`;

// W598 A-06: the deny-list now covers every environment variable the platform uses (KIORLY_ENV, ENV_TAG too) and every production alias.
// Unset stays allowed on purpose: this server is for local development and tests (see the banner).
const PROD_ALIASES = new Set(['production', 'prod', 'prd', 'live']);

export function assertNotProduction(env: NodeJS.ProcessEnv = process.env): void {
  const flagged = [env.NODE_ENV, env.KX_ENV, env.APP_ENV, env.KIORLY_ENV, env.ENV_TAG].some((v) => PROD_ALIASES.has((v ?? '').trim().toLowerCase()));
  if (flagged) {
    console.error(DEV_ONLY_BANNER);
    console.error('REFUSING TO START: NODE_ENV, KX_ENV, APP_ENV, KIORLY_ENV or ENV_TAG indicates production (production, prod, prd or live). The dev IdP is development-only.');
    throw new Error('dev-idp refuses to start in production');
  }
}
