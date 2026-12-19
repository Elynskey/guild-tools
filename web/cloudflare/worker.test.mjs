import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The Worker's Access check with a throwaway signing key standing in for the Access team's: certs come from a stubbed fetch.
const TEAM = 'https://team.cloudflareaccess.com';
const AUD = 'aud-tag';
const env = {
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  PROXY_BASE_URL: 'https://proxy.example/api',
  PROXY_API_KEY: 'k',
  ASSETS: { fetch: async () => new Response('<html>page</html>', { headers: { 'Content-Type': 'text/html' } }) },
  TEST_FILES: { get: async (key) => (key === 'manifest.json' ? { body: '{"version":"1"}', size: 15, httpEtag: '"e"' } : null) },
};

let keyPair;
let jwk;
let worker;
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

async function token(claims, { kid = 'k1', key = keyPair.privateKey } = {}) {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid }));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}
const now = () => Math.floor(Date.now() / 1000);
const person = (extra = {}) => ({ iss: TEAM, aud: [AUD], exp: now() + 600, email: 'officer@example.com', ...extra });
const serviceToken = (extra = {}) => ({ iss: TEAM, aud: [AUD], exp: now() + 600, sub: '', common_name: 'id.access', ...extra });

async function get(path, jwt, init = {}) {
  const headers = jwt ? { 'Cf-Access-Jwt-Assertion': jwt } : {};
  return worker.fetch(new Request(`https://w.example${path}`, { ...init, headers }), env);
}

beforeAll(async () => {
  keyPair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  jwk = { ...(await crypto.subtle.exportKey('jwk', keyPair.publicKey)), kid: 'k1', alg: 'RS256' };
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (url, init) => {
    if (String(url) === `${TEAM}/cdn-cgi/access/certs`) return new Response(JSON.stringify({ keys: [jwk] }));
    if (String(url).startsWith('https://proxy.example/')) return new Response(JSON.stringify({ upstream: String(url), key: init.headers['X-Proxy-Key'] }), { headers: { 'Content-Type': 'application/json' } });
    return realFetch(url, init);
  });
  worker = (await import('./worker.js')).default;
});
afterEach(() => vi.clearAllMocks());

describe('guild-tools-web Worker', () => {
  it('refuses everything without an Access token, page files included', async () => {
    for (const p of ['/', '/assets/x.js', '/api/loot-records', '/test/manifest.json']) expect((await get(p)).status).toBe(403);
  });

  it('serves the page and the API to a signed-in person', async () => {
    const jwt = await token(person());
    expect((await get('/', jwt)).status).toBe(200);
    const api = await get('/api/loot-records', jwt);
    expect(api.status).toBe(200);
    expect(await api.json()).toEqual({ upstream: 'https://proxy.example/api/loot-records', key: 'k' });
    expect((await get('/api/nope', jwt)).status).toBe(404);
    expect((await get('/api/loot-records', jwt, { method: 'POST' })).status).toBe(405);
  });

  it('gives a service token (the Test app) /test/* and nothing else', async () => {
    const jwt = await token(serviceToken());
    expect((await get('/test/manifest.json', jwt)).status).toBe(200);
    for (const p of ['/', '/assets/x.js', '/api/loot-records']) expect((await get(p, jwt)).status).toBe(403);
  });

  it('refuses a token that is forged, expired, for another app or another team', async () => {
    const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const bad = [
      await token(person(), { key: other.privateKey }),
      await token(person({ exp: now() - 5 })),
      await token(person({ aud: ['someone-else'] })),
      await token(person({ iss: 'https://evil.cloudflareaccess.com' })),
      await token(person(), { kid: 'unknown' }),
      'not.a.jwt',
    ];
    for (const jwt of bad) expect((await get('/', jwt)).status).toBe(403);
  });

  it('keeps test downloads to plain file names', async () => {
    const jwt = await token(person());
    for (const p of ['/test/sub/x.exe', '/test/x.sh', '/test/missing.zip']) expect((await get(p, jwt)).status).toBe(404);
  });
});
