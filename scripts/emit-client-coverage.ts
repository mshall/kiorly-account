import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const idp = JSON.parse(readFileSync(join(ROOT, 'config/idp.json'), 'utf8')) as {
  clients: Array<{
    clientId: string;
    name: string;
    type: string;
    grantTypes: string[];
    pkce?: string;
    applicationType?: string;
    environments: Record<
      string,
      { redirectUris?: string[]; postLogoutRedirectUris?: string[]; backchannelLogoutUri?: string }
    >;
  }>;
};

const rows: string[] = [];
rows.push('# Client coverage (generated from config/idp.json)');
rows.push('');
rows.push(
  `Generated 2026-12-13. Clients: **${idp.clients.length}**. One row per client × environment. This table is inventory, not verify evidence.`,
);
rows.push('');
rows.push('| client | env | type | grants | pkce | redirects | post-logout | backchannel | notes |');
rows.push('|---|---|---|---|---|---|---|---|---|');
for (const c of idp.clients) {
  for (const [env, e] of Object.entries(c.environments)) {
    const redir = (e.redirectUris ?? []).join('; ') || '—';
    const pending = /TODO_NEEDS_HUMAN/.test(JSON.stringify(e));
    const note = pending ? 'callbacks incomplete' : env === 'local' ? 'dev-idp' : 'registered in idp.json';
    rows.push(
      `| ${c.clientId} | ${env} | ${c.type}${c.applicationType ? '/' + c.applicationType : ''} | ${c.grantTypes.join(',')} | ${c.pkce ?? ''} | ${redir} | ${(e.postLogoutRedirectUris ?? []).join('; ') || '—'} | ${e.backchannelLogoutUri ?? '—'} | ${note} |`,
    );
  }
}
mkdirSync(join(ROOT, 'Docs'), { recursive: true });
writeFileSync(join(ROOT, 'Docs/CLIENT_COVERAGE.md'), rows.join('\n') + '\n');
console.log(`wrote Docs/CLIENT_COVERAGE.md (${idp.clients.length} clients)`);
