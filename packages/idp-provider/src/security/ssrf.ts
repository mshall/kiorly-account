/**
 * Outbound URL policy for provider probes and Admin API calls (CLOSE-011).
 *
 * Provider endpoints come from operator-edited configuration, so every outbound request is treated as untrusted input:
 * https only (http only for explicitly allowed isolated hosts), no credentials in the URL, no loopback / private / link-local /
 * metadata addresses unless the exact host is allow-listed for an isolated environment, no redirects, bounded time and size.
 * `safeFetch` connects to the address that was validated (no second DNS lookup), so DNS rebinding cannot swap the target.
 */
import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

export type OutboundRefusalCode =
  | 'URL_INVALID'
  | 'SCHEME_REFUSED'
  | 'CREDENTIALS_IN_URL'
  | 'HOST_REFUSED'
  | 'PRIVATE_ADDRESS'
  | 'DNS_FAILED'
  | 'REDIRECT_REFUSED'
  | 'RESPONSE_TOO_LARGE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR';

export class OutboundRequestRefusedError extends Error {
  constructor(readonly code: OutboundRefusalCode, message: string) {
    super(message);
    this.name = 'OutboundRequestRefusedError';
  }
}

export type LookupFn = (host: string) => Promise<Array<{ address: string; family: number }>>;

export interface OutboundPolicy {
  /** Permit http: — only for exact hosts in `allowPrivateHosts` (isolated workstation Keycloak, dev IdP). */
  allowHttp?: boolean;
  /** Exact hostnames that may resolve to loopback/private addresses (isolated environments only). */
  allowPrivateHosts?: readonly string[];
  lookup?: LookupFn;
}

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa'];
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'instance-data']);

function v4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
];

function inV4Range(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}

function expandV6(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0]!;
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = v4ToInt(v4[1]!);
    s = `${s.slice(0, -v4[1]!.length)}${((n >>> 16) & 0xffff).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const parts = s.split('::');
  if (parts.length > 2) return null;
  const parse = (p: string) => (p ? p.split(':').map((h) => (/^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN)) : []);
  const head = parse(parts[0]!);
  if (parts.length === 1) return head.length === 8 && head.every((x) => !Number.isNaN(x)) ? head : null;
  const tail = parse(parts[1]!);
  const fill = 8 - head.length - tail.length;
  if (fill < 1) return null;
  const out = [...head, ...new Array<number>(fill).fill(0), ...tail];
  return out.every((x) => !Number.isNaN(x)) ? out : null;
}

/** True for addresses an outbound probe must never reach (loopback, private, link-local incl. cloud metadata, CGNAT, multicast, reserved). */
export function isBlockedAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return V4_BLOCKED.some(([base, bits]) => inV4Range(ip, base, bits));
  if (family !== 6) return true;
  const w = expandV6(ip);
  if (!w) return true;
  if (w.every((x) => x === 0)) return true; // ::
  if (w.slice(0, 7).every((x) => x === 0) && w[7] === 1) return true; // ::1
  // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::/96): judge the embedded IPv4 address
  if ((w.slice(0, 5).every((x) => x === 0) && w[5] === 0xffff) || (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((x) => x === 0))) {
    const v4 = `${w[6]! >>> 8}.${w[6]! & 0xff}.${w[7]! >>> 8}.${w[7]! & 0xff}`;
    return isBlockedAddress(v4);
  }
  if ((w[0]! & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local (includes fd00:ec2::254 metadata)
  if ((w[0]! & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((w[0]! & 0xff00) === 0xff00) return true; // multicast
  if (w[0] === 0x2001 && w[1] === 0x0db8) return true; // documentation
  return false;
}

const defaultLookup: LookupFn = async (host) => dnsLookup(host, { all: true, verbatim: true });

export interface ValidatedOutboundTarget {
  url: URL;
  /** Address the request must connect to (validated). */
  address: string;
  family: number;
}

/** Validate a URL against the outbound policy and resolve it to one vetted address. Throws OutboundRequestRefusedError. */
export async function assertSafeOutboundUrl(raw: string, policy: OutboundPolicy = {}): Promise<ValidatedOutboundTarget> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new OutboundRequestRefusedError('URL_INVALID', 'Outbound URL is not a valid absolute URL');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const allowedPrivate = (policy.allowPrivateHosts ?? []).map((h) => h.toLowerCase()).includes(host);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && policy.allowHttp && allowedPrivate)) {
    throw new OutboundRequestRefusedError('SCHEME_REFUSED', `Outbound scheme ${url.protocol} refused (https required)`);
  }
  if (url.username || url.password) throw new OutboundRequestRefusedError('CREDENTIALS_IN_URL', 'Credentials in outbound URLs are refused');
  if (!allowedPrivate && (BLOCKED_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)))) {
    throw new OutboundRequestRefusedError('HOST_REFUSED', `Outbound host ${host} refused`);
  }
  let addresses: Array<{ address: string; family: number }>;
  if (isIP(host)) addresses = [{ address: host, family: isIP(host) }];
  else {
    try {
      addresses = await (policy.lookup ?? defaultLookup)(host);
    } catch {
      throw new OutboundRequestRefusedError('DNS_FAILED', `Outbound host ${host} did not resolve`);
    }
  }
  if (!addresses.length) throw new OutboundRequestRefusedError('DNS_FAILED', `Outbound host ${host} did not resolve`);
  // every answer must be acceptable: a mixed public/private answer is a rebinding signal
  if (!allowedPrivate && addresses.some((a) => isBlockedAddress(a.address))) {
    throw new OutboundRequestRefusedError('PRIVATE_ADDRESS', `Outbound host ${host} resolves to a non-public address`);
  }
  return { url, address: addresses[0]!.address, family: addresses[0]!.family };
}

export interface SafeFetchOptions {
  method?: 'GET' | 'POST' | 'PUT';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
}

export interface SafeFetchResult {
  status: number;
  headers: Record<string, string>;
  text: string;
}

/**
 * One outbound request under the policy: connects to the vetted address (pinned lookup), never follows redirects,
 * aborts after `timeoutMs`, refuses bodies larger than `maxBytes`. Error messages never contain headers or bodies.
 */
export async function safeFetch(raw: string, policy: OutboundPolicy = {}, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const target = await assertSafeOutboundUrl(raw, policy);
  const timeoutMs = opts.timeoutMs ?? 5000;
  const maxBytes = opts.maxBytes ?? 256 * 1024;
  const mod = target.url.protocol === 'https:' ? https : http;
  return new Promise<SafeFetchResult>((resolve, reject) => {
    const req = mod.request(
      target.url,
      {
        method: opts.method ?? 'GET',
        headers: { accept: 'application/json', ...(opts.headers ?? {}) },
        lookup: (_h: string, o: unknown, cb: unknown) => {
          const all = typeof o === 'object' && o !== null && (o as { all?: boolean }).all;
          const done = cb as (err: Error | null, a: unknown, f?: number) => void;
          if (all) done(null, [{ address: target.address, family: target.family }]);
          else done(null, target.address, target.family);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          reject(new OutboundRequestRefusedError('REDIRECT_REFUSED', `Outbound request answered with a redirect (${status}); redirects are not followed`));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy();
            reject(new OutboundRequestRefusedError('RESPONSE_TOO_LARGE', `Outbound response exceeded ${maxBytes} bytes`));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => {
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) if (typeof v === 'string') headers[k] = v;
          resolve({ status, headers, text: Buffer.concat(chunks).toString('utf8') });
        });
        res.on('error', () => reject(new OutboundRequestRefusedError('NETWORK_ERROR', 'Outbound response stream failed')));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new OutboundRequestRefusedError('TIMEOUT', `Outbound request exceeded ${timeoutMs} ms`));
    });
    req.on('error', (e) => {
      if (e instanceof OutboundRequestRefusedError) return reject(e);
      reject(new OutboundRequestRefusedError('NETWORK_ERROR', `Outbound request failed (${(e as NodeJS.ErrnoException).code ?? 'error'})`));
    });
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

/** `safeFetch` + JSON parse; non-JSON bodies are reported without echoing them. */
export async function safeFetchJson<T = unknown>(raw: string, policy: OutboundPolicy = {}, opts: SafeFetchOptions = {}): Promise<{ status: number; json: T | null; headers: Record<string, string> }> {
  const r = await safeFetch(raw, policy, opts);
  let json: T | null = null;
  try {
    json = r.text ? (JSON.parse(r.text) as T) : null;
  } catch {
    json = null;
  }
  return { status: r.status, json, headers: r.headers };
}
