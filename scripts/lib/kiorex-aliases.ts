import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type AliasStatus = 'active' | 'retired' | 'planned';

export type KiorexAlias = {
  host: string;
  owner: string;
  status: AliasStatus;
  reason: string;
  retirement?: string;
  replacement?: string;
  newUsersAllowed: boolean;
};

export type AliasDoc = { schemaVersion: number; aliases: KiorexAlias[] };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_ALIAS_PATH = join(ROOT, 'config/kiorex-aliases.json');

export function loadAliases(path = DEFAULT_ALIAS_PATH): AliasDoc {
  return JSON.parse(readFileSync(path, 'utf8')) as AliasDoc;
}

export function aliasForHost(host: string, doc?: AliasDoc): KiorexAlias | undefined {
  const h = host.trim().toLowerCase();
  return (doc ?? loadAliases()).aliases.find((a) => a.host.toLowerCase() === h);
}

export class RetiredAliasError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetiredAliasError';
  }
}

/** Refuse provisioning new users onto retired hosts (passport.test.kiorex.com). */
export function assertNewUsersAllowed(host: string, doc?: AliasDoc): void {
  const row = aliasForHost(host, doc);
  if (!row) throw new RetiredAliasError(`unknown identity host: ${host}`);
  if (row.status === 'retired' || row.newUsersAllowed === false) {
    throw new RetiredAliasError(
      `new users forbidden on ${row.host} (${row.status}: ${row.reason}${row.replacement ? `; use ${row.replacement}` : ''})`,
    );
  }
}
