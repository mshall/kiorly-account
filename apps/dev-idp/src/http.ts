import { isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';

export async function readBody(req: IncomingMessage, limit = 256 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new Error('body too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function readForm(req: IncomingMessage): Promise<Record<string, string>> {
  const buf = await readBody(req);
  const ct = String(req.headers['content-type'] ?? '');
  if (ct.includes('application/json')) return buf.length ? JSON.parse(buf.toString('utf8')) : {};
  return Object.fromEntries(new URLSearchParams(buf.toString('utf8')));
}

/**
 * Custom URL schemes of the registered native clients (kiorly://, kiorly-patient://, exp+kiorly://, plus legacy kiorlyteam://, exp+kiorly-team://). CSP `form-action` also governs the
 * redirect chain that follows a form POST, and without these schemes iOS Safari / ASWebAuthenticationSession refuses the final
 * 302 to `kiorly-patient://auth/callback` after "Not now"/Verify: the sign-in sheet then sits on the last screen and the app never gets its code.
 */
let nativeSchemes: string[] = [];
export function setNativeFormActionSchemes(uris: Iterable<string>): void {
  const out = new Set<string>();
  for (const u of uris) { const m = /^([a-z][a-z0-9+.-]*):/i.exec(u); if (m && !/^https?$/i.test(m[1]!)) out.add(`${m[1]!.toLowerCase()}:`); }
  nativeSchemes = [...out];
}
const formAction = () => ['\'self\'', 'http:', 'https:', ...nativeSchemes].join(' ');

export function send(res: ServerResponse, status: number, body: string | object, headers: Record<string, string> = {}): void {
  const isStr = typeof body === 'string';
  res.writeHead(status, {
    'content-type': isStr ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex, nofollow', // Passport is never indexed, in every environment (SEO guard)
    'content-security-policy': `default-src 'self'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action ${formAction()}`,
    ...headers,
  });
  res.end(isStr ? body : JSON.stringify(body));
}

export const redirect = (res: ServerResponse, to: string): void => {
  res.writeHead(303, { location: to, 'cache-control': 'no-store' });
  res.end();
};

/**
 * Real client address. Without KX_TRUST_PROXY the socket peer. With it, the RIGHTMOST X-Forwarded-For entry: the address the nearest trusted proxy
 * appended (the leftmost entries are client-controlled and spoofable). The origin router (Caddy) overwrites the header with the single address
 * CloudFront saw; see infra/tofu/deploy/compose/Caddyfile. A value that is not an IP address is ignored.
 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const parts = String(req.headers['x-forwarded-for'] ?? '').split(',');
    const last = parts[parts.length - 1]?.trim();
    if (last && isIP(last)) return last;
  }
  return req.socket.remoteAddress ?? 'unknown';
}
