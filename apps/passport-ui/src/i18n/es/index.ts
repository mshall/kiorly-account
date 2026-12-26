import { esShell } from './shell';
import { esSecurity } from './security';
import { esFamily } from './family';
import { esLinking } from './linking';
import { esOrgs } from './orgs';
import { esPrivacy } from './privacy';
import { esErrors } from './errors';
import { esAdmin } from './admin';
import { esPhone } from './phone';

/** Runtime catalogue: MACHINE_DRAFT keys only. The held (NEEDS_NATIVE_REVIEW) keys live in ./held and are intentionally not merged. */
export const es: Record<string, string> = {
  ...esShell,
  ...esSecurity,
  ...esFamily,
  ...esLinking,
  ...esOrgs,
  ...esPrivacy,
  ...esErrors,
  ...esAdmin,
  ...esPhone,
};
export { esHeld } from './held';
