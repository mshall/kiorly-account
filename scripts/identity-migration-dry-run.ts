/**
 * Redacted Cognito → Keycloak migration inventory. Never prints hashes, authenticator secrets, OTPs, or refresh tokens.
 */
import { resolvePlacement } from './lib/identity-placement.js';

const env = process.argv.includes('--env') ? process.argv[process.argv.indexOf('--env') + 1] : 'test';
const market = process.argv.includes('--market') ? process.argv[process.argv.indexOf('--market') + 1] : 'EG';
resolvePlacement({ env, market });

console.log(
  JSON.stringify(
    {
      command: 'migration-dry-run',
      synthetic: process.argv.includes('--synthetic'),
      status: 'NOT RUN',
      counts: { sourceUsers: 'UNVERIFIED', duplicates: 'UNVERIFIED', privilegedSeats: 'UNVERIFIED' },
      portable: { passwords: false, authenticatorSecrets: false, passkeyPrivateKeys: false, refreshTokens: false },
      note: 'Requires authorized Cognito DescribeUserPool metadata. No export executed in this session.',
    },
    null,
    2,
  ),
);
