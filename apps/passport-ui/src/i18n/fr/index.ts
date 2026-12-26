import { frShell } from './shell';
import { frSecurity } from './security';
import { frFamily } from './family';
import { frLinking } from './linking';
import { frOrgs } from './orgs';
import { frPrivacy } from './privacy';
import { frErrors } from './errors';
import { frAdmin } from './admin';
import { frPhone } from './phone';

/** Runtime catalogue: MACHINE_DRAFT keys only. The held (NEEDS_NATIVE_REVIEW) keys live in ./held and are intentionally not merged. */
export const fr: Record<string, string> = {
  ...frShell,
  ...frSecurity,
  ...frFamily,
  ...frLinking,
  ...frOrgs,
  ...frPrivacy,
  ...frErrors,
  ...frAdmin,
  ...frPhone,
};
export { frHeld } from './held';
