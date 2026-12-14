/**
 * Secret references for provider credentials (CLOSE-011).
 *
 * Configuration stores references only (`env:NAME`, `aws-sm:/path`, `huawei-csms:/path`). Values are resolved at call time by a
 * resolver, kept in memory for the request, and never written to logs, audit rows, errors or API responses.
 */
import { isSecretRef } from '../config.js';

export class SecretResolutionError extends Error {
  constructor(readonly code: 'SECRET_REF_INVALID' | 'SECRET_BACKEND_UNAVAILABLE' | 'SECRET_NOT_FOUND', message: string) {
    super(message);
    this.name = 'SecretResolutionError';
  }
}

export interface SecretResolver {
  resolve(ref: string): Promise<string>;
}

export type SecretBackend = (path: string) => Promise<string | undefined>;

/**
 * Resolver over env refs plus optional injected backends for `aws-sm:` / `huawei-csms:`. A backend that is not configured is
 * reported honestly as SECRET_BACKEND_UNAVAILABLE (never silently empty).
 */
export function createSecretResolver(opts: { env?: NodeJS.ProcessEnv; awsSecretsManager?: SecretBackend; huaweiCsms?: SecretBackend } = {}): SecretResolver {
  const env = opts.env ?? process.env;
  return {
    async resolve(ref: string): Promise<string> {
      if (!isSecretRef(ref)) throw new SecretResolutionError('SECRET_REF_INVALID', 'Value is not a secret reference');
      const [scheme, ...rest] = ref.split(':');
      const path = rest.join(':');
      let value: string | undefined;
      if (scheme === 'env') value = env[path];
      else if (scheme === 'aws-sm') {
        if (!opts.awsSecretsManager) throw new SecretResolutionError('SECRET_BACKEND_UNAVAILABLE', 'aws-sm backend is not configured in this process');
        value = await opts.awsSecretsManager(path);
      } else if (scheme === 'huawei-csms') {
        if (!opts.huaweiCsms) throw new SecretResolutionError('SECRET_BACKEND_UNAVAILABLE', 'huawei-csms backend is not configured in this process');
        value = await opts.huaweiCsms(path);
      }
      if (!value) throw new SecretResolutionError('SECRET_NOT_FOUND', `Secret reference ${scheme}:… did not resolve`);
      return value;
    },
  };
}

/** Replace every occurrence of known secret values (and bearer tokens) in a string. */
export function redactSecrets(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('[REDACTED]');
  return out
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]')
    .replace(/("?(?:client_secret|password|access_token|refresh_token|id_token|secret)"?\s*[:=]\s*"?)[^"&,\s}]+/gi, '$1[REDACTED]');
}

const SECRET_KEY_RE = /(secret|password|passwd|token|private.?key|credential|api.?key)/i;
/** Names that contain a secret-ish word but hold public identifiers (tokenRealm, tokenEndpoint, clientCredentials.clientId…). */
const PUBLIC_KEY_RE = /(Realm|Id|Url|Uri|Endpoint|Use|Type|Mode|Kind)$/;

/**
 * Paths of values that look like plaintext secrets: a secret-named key whose value is a non-empty string that is not a
 * secret reference. Keys ending in `Ref` must hold a reference.
 */
export function findPlaintextSecrets(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => findPlaintextSecrets(v, `${path}[${i}]`));
  if (!value || typeof value !== 'object') return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const p = path ? `${path}.${k}` : k;
    const secretNamed = /Ref$/.test(k) || (SECRET_KEY_RE.test(k) && !PUBLIC_KEY_RE.test(k));
    if (typeof v === 'string' && v.trim() && secretNamed && !isSecretRef(v.trim())) out.push(p);
    else if (v && typeof v === 'object') out.push(...findPlaintextSecrets(v, p));
  }
  return out;
}
