import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Distinct identity environments. Production is never aliased from pilot. */
export type IdentityEnv = 'local' | 'aws-test' | 'post-deploy' | 'pilot' | 'production';

export class PlacementDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlacementDeniedError';
  }
}

export type PlacementDoc = {
  schemaVersion: number;
  unknownTarget: 'deny';
  hosted_test: {
    provider: 'aws';
    targetRef: string;
    accountId: string;
    region: string;
    productionDataAllowed: false;
    huaweiForbidden: true;
  };
  local: { provider: 'workstation'; productionDataAllowed: false };
  pilot: {
    provider: string;
    inheritsHostedTest: boolean;
    enabled: boolean;
    approvalRequired: boolean;
    productionDataAllowed: false;
  };
  production: Record<
    string,
    {
      provider: string | null;
      region: string | null;
      enabled: boolean;
      approvalRequired: boolean;
      awsForbidden?: boolean;
      inheritFromTestAccountForbidden?: boolean;
    }
  >;
  allowlist: {
    awsTestAccountIds: string[];
    awsTestRegions: string[];
    huaweiEgRegions: string[];
    awsAeRegions: string[];
  };
  issuers: Record<string, string>;
  realms: string[];
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_PLACEMENT_PATH = join(ROOT, 'config/placement.json');

export function loadPlacement(path = DEFAULT_PLACEMENT_PATH): PlacementDoc {
  if (!existsSync(path)) throw new PlacementDeniedError(`placement config missing: ${path}`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch {
    throw new PlacementDeniedError(`placement config malformed: ${path}`);
  }
  if (!raw || typeof raw !== 'object') throw new PlacementDeniedError('placement config malformed: not an object');
  const doc = raw as PlacementDoc;
  if (doc.schemaVersion !== 1) throw new PlacementDeniedError('placement config malformed: schemaVersion');
  if (doc.unknownTarget !== 'deny') throw new PlacementDeniedError('placement config malformed: unknownTarget must be deny');
  if (!doc.hosted_test?.accountId || !doc.hosted_test.region) {
    throw new PlacementDeniedError('placement config malformed: hosted_test incomplete');
  }
  if (!doc.production || typeof doc.production !== 'object') {
    throw new PlacementDeniedError('placement config malformed: production map missing');
  }
  return doc;
}

export function normalizeEnv(raw: string | undefined | null): IdentityEnv {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'local' || v === 'dev' || v === 'workstation') return 'local';
  if (v === 'test' || v === 'aws-test' || v === 'kx-test' || v === 'hosted_test' || v === 'hosted-test') return 'aws-test';
  if (v === 'post-deploy' || v === 'post_deploy' || v === 'postdeploy') return 'post-deploy';
  if (v === 'pilot') return 'pilot';
  if (v === 'production' || v === 'prod') return 'production';
  throw new PlacementDeniedError(`unknown environment: ${raw ?? '(empty)'}`);
}

export function normalizeMarket(raw: string | undefined | null): string {
  const v = (raw ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(v)) throw new PlacementDeniedError(`unknown market: ${raw ?? '(empty)'}`);
  return v;
}

export type ResolvedPlacement = {
  env: IdentityEnv;
  market: string;
  provider: string;
  region: string | null;
  accountId: string | null;
  productionDataAllowed: boolean;
  applyAllowed: boolean;
  issuer: string | null;
  reasons: string[];
};

function issuerFor(doc: PlacementDoc, env: IdentityEnv): string | null {
  if (env === 'local') return doc.issuers.localDevIdp ?? null;
  if (env === 'aws-test' || env === 'post-deploy') return doc.issuers.testPassportUi ?? doc.issuers.testKeycloakConsumer ?? null;
  if (env === 'pilot') return doc.issuers.testPassportUi ?? null;
  return doc.issuers.productionEgKeycloakConsumer ?? doc.issuers.legacyCognitoProduction ?? null;
}

/** Untrusted request headers must never select placement. */
export function placementFromRequestHeaders(headers: Record<string, string | undefined>): never {
  void headers;
  throw new PlacementDeniedError('placement cannot be selected from request headers');
}

let lookalikeCache: string[] | null = null;

function deniedLookalikeHosts(): string[] {
  if (lookalikeCache) return lookalikeCache;
  const p = join(ROOT, 'config', 'identity-placement-lookalikes.json');
  const raw = JSON.parse(readFileSync(p, 'utf8')) as { deniedIssuerHosts: string[] };
  lookalikeCache = raw.deniedIssuerHosts.map((h) => h.trim().toLowerCase());
  return lookalikeCache;
}

export function assertIssuerHostAllowed(hostname: string, doc?: PlacementDoc): void {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (deniedLookalikeHosts().includes(host)) {
    throw new PlacementDeniedError(`lookalike or retired issuer host refused: ${host}`);
  }
  const placement = doc ?? loadPlacement();
  const allowed = new Set(
    Object.values(placement.issuers)
      .map((u) => {
        try {
          return new URL(u).hostname.toLowerCase();
        } catch {
          return '';
        }
      })
      .filter(Boolean),
  );
  allowed.add('localhost');
  allowed.add('127.0.0.1');
  if (!allowed.has(host)) throw new PlacementDeniedError(`issuer host not on placement allowlist: ${host}`);
}

function hostedTestPlacement(doc: PlacementDoc, env: IdentityEnv, market: string, observed: NonNullable<Parameters<typeof resolvePlacement>[0]['observed']>): ResolvedPlacement {
  if (observed.provider === 'huawei' || observed.region?.startsWith('af-')) {
    throw new PlacementDeniedError('hosted TEST on Huawei is forbidden');
  }
  if (observed.accountId && !doc.allowlist.awsTestAccountIds.includes(observed.accountId)) {
    throw new PlacementDeniedError(`TEST account ${observed.accountId} is not on the AWS TEST allowlist`);
  }
  if (observed.region && !doc.allowlist.awsTestRegions.includes(observed.region)) {
    throw new PlacementDeniedError(`TEST region ${observed.region} is not on the AWS TEST allowlist`);
  }
  if (observed.provider && observed.provider !== 'aws') {
    throw new PlacementDeniedError(`hosted TEST must be aws, got ${observed.provider}`);
  }
  const apply = env === 'aws-test' && Boolean(observed.apply);
  return {
    env,
    market,
    provider: 'aws',
    region: doc.hosted_test.region,
    accountId: doc.hosted_test.accountId,
    productionDataAllowed: false,
    applyAllowed: apply,
    issuer: issuerFor(doc, env),
    reasons: [`market=${market} is fixture/policy only; placement is AWS TEST eu-central-1`, `applyAllowed=${apply}`],
  };
}

export function resolvePlacement(input: {
  env: string;
  market: string;
  observed?: {
    provider?: string;
    region?: string;
    accountId?: string;
    apply?: boolean;
    founderApprovalRef?: string;
    fallbackToTest?: boolean;
  };
  doc?: PlacementDoc;
}): ResolvedPlacement {
  const doc = input.doc ?? loadPlacement();
  const env = normalizeEnv(input.env);
  const market = normalizeMarket(input.market);
  const observed = input.observed ?? {};

  if (observed.fallbackToTest && env === 'production') {
    throw new PlacementDeniedError('forbidden fallback: production must not inherit AWS TEST placement');
  }

  if (env === 'local') {
    if (observed.apply) throw new PlacementDeniedError('local environment cannot run hosted deploy');
    return {
      env,
      market,
      provider: 'workstation',
      region: null,
      accountId: null,
      productionDataAllowed: false,
      applyAllowed: false,
      issuer: issuerFor(doc, env),
      reasons: ['workstation-only'],
    };
  }

  if (env === 'aws-test' || env === 'post-deploy') {
    return hostedTestPlacement(doc, env, market, observed);
  }

  if (env === 'pilot') {
    const base = hostedTestPlacement(doc, env, market, { ...observed, apply: false });
    if (observed.apply) throw new PlacementDeniedError('pilot apply is locked');
    return { ...base, applyAllowed: false, reasons: [...base.reasons, 'pilot apply locked'] };
  }

  const row = doc.production[market];
  if (!row) throw new PlacementDeniedError(`production market ${market} is denied by default`);
  if (row.provider == null || row.region == null) {
    throw new PlacementDeniedError(`production market ${market} has no approved provider/region`);
  }
  if (market === 'EG' && (observed.provider === 'aws' || (observed.region && !doc.allowlist.huaweiEgRegions.includes(observed.region)))) {
    throw new PlacementDeniedError('Egypt production on AWS is forbidden');
  }
  if (row.inheritFromTestAccountForbidden && observed.accountId && doc.allowlist.awsTestAccountIds.includes(observed.accountId)) {
    throw new PlacementDeniedError('production AE must not inherit the AWS TEST account');
  }
  if (observed.accountId && env === 'production' && doc.allowlist.awsTestAccountIds.includes(observed.accountId) && market !== 'AE') {
    throw new PlacementDeniedError(`crossed accounts: production ${market} must not use the AWS TEST account`);
  }
  if (observed.provider && observed.provider !== row.provider) {
    throw new PlacementDeniedError(`production ${market} provider must be ${row.provider}`);
  }
  if (observed.region && observed.region !== row.region) {
    throw new PlacementDeniedError(`production ${market} region must be ${row.region}`);
  }
  // V5 P0: production stays locked even when a founder approval ref is present.
  const applyAllowed = false;
  if (observed.apply) {
    throw new PlacementDeniedError(`production ${market} apply is locked (enabled=${row.enabled})`);
  }
  return {
    env,
    market,
    provider: row.provider,
    region: row.region,
    accountId: null,
    productionDataAllowed: true,
    applyAllowed,
    issuer: issuerFor(doc, env),
    reasons: [`approvalRequired=${row.approvalRequired}`, `enabled=${row.enabled}`, 'production apply locked'],
  };
}
