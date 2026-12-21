/**
 * Derives the registry-backed values of the site build (this site = service `kiorly.business`, sign-in = `kiorly.app`, join requests and plans = `kiorly.api` /api/v1/public/leads and /api/v1/public/plans) from the service URL registry
 * (ADR-059), using the registry's own validator module. Nothing is typed here: the hosts exist only in _docs/registry/service-url-registry.yaml.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SITE_SERVICE = 'kiorly.business';
export const HOME_SERVICE = 'kiorly.app';
export const API_SERVICE = 'kiorly.api';

interface Registry { environments: Array<{ id: string }> }
interface RegistryModule { load(file: string): Registry; hostOf(reg: Registry, service: string, env: string): string | null }

export function defaultRegistryFile(): string { return process.env.KX_REGISTRY_FILE || path.resolve(here, '../../../../_docs/registry/service-url-registry.yaml'); }

export async function loadRegistryEnv(envId: string, registryFile = defaultRegistryFile()): Promise<Record<string, string>> {
  if (!existsSync(registryFile)) throw new Error(`registry not found at ${registryFile}: pass --registry <file> or set KX_REGISTRY_FILE (it lives in the workspace repository, _docs/registry), or set KIORLY_SITE_ORIGIN and KIORLY_HOME_URL yourself`);
  const mod = (await import(pathToFileURL(path.join(path.dirname(registryFile), 'validate-registry.mjs')).href)) as RegistryModule;
  const reg = mod.load(registryFile);
  if (!reg.environments.some((e) => e.id === envId)) throw new Error(`unknown environment "${envId}" in the registry`);
  const site = mod.hostOf(reg, SITE_SERVICE, envId); const home = mod.hostOf(reg, HOME_SERVICE, envId);
  if (!site || !home) throw new Error(`the registry has no host for ${SITE_SERVICE} or ${HOME_SERVICE} in ${envId}`);
  const api = mod.hostOf(reg, API_SERVICE, envId);
  // V4-P0-BRAND: registry still lists kiorly.api as api.test.kiorly.com and
  // kiorly.marketplace as test.kiorly.com, while kiorly.marketing is already
  // test.kiorly.com and serves /api/v1/public/* with CORS for business.*. Prefer
  // that Kiorly hostname so baked HTML does not embed kiorly API hosts.
  // api.test.kiorly.com has no DNS yet (HOSTED_PLANS_PROBE).
  const marketing = mod.hostOf(reg, 'kiorly.marketing', envId);
  let publicApiHost = api;
  if (api && marketing && /kiorly/i.test(api) && !/kiorly/i.test(marketing)) {
    publicApiHost = marketing;
  }
  return {
    KIORLY_SITE_ORIGIN: `https://${site}`,
    KIORLY_HOME_URL: `https://${home}`,
    ...(publicApiHost
      ? {
          KIORLY_LEAD_ENDPOINT: `https://${publicApiHost}/api/v1/public/leads`,
          KIORLY_PLANS_ENDPOINT: `https://${publicApiHost}/api/v1/public/plans`,
          KIORLY_SEO_SETTINGS_URL: `https://${publicApiHost}/api/v1/public/seo-settings/kiorly-site`,
        }
      : {}),
  };
}
