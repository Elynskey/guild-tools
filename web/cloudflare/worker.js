// Guild Tools phone page on Cloudflare Workers -- the same job web/deploy/guild-tools-web.conf does on the VPS.
//
// Every request, the page's own files included, must carry a valid Cloudflare Access token (the officer login; see verifyAccess).
// With Access off or misconfigured there is no valid token and this answers 403 for everything: nothing is ever served unprotected.
//
// The page is READ-ONLY and never holds a secret: the browser calls /api/*, and this Worker forwards each call to the Guild Tools
// proxy with the proxy key (a Worker secret) added here. Only these four routes exist, each with the one method the page needs.
// The roster route is a POST on the proxy (it runs the cached fetch) but changes no guild data.
//
// /test/* is the Guild Tools TEST downloads page (the Test installer, the test addon, manifest.json), served from the R2 bucket that
// scripts/publish-test-build.mjs uploads to. Officers reach it through the same sign-in; the Test app's own update check reaches it
// with an Access service token, and a service token gets /test/* only -- never the page or the guild API.
const ROUTES = { '/roster': 'POST', '/loot-records': 'GET', '/loot-capture/heartbeats': 'GET', '/professions/cached': 'GET' };

const SECURITY_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SECURITY_HEADERS } });
}

async function api(request, env, route) {
  const method = ROUTES[route];
  if (!method) return json(404, { error: 'not found' });
  if (request.method !== method) return json(405, { error: 'method not allowed' });
  if (!env.PROXY_BASE_URL || !env.PROXY_API_KEY) return json(500, { error: 'gateway not configured' });
  const search = new URL(request.url).search;
  try {
    const upstream = await fetch(`${env.PROXY_BASE_URL}${route}${search}`, {
      method,
      headers: { 'X-Proxy-Key': env.PROXY_API_KEY, 'X-Guild-Tools-Mode': 'prod', Accept: 'application/json' },
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json', 'Cache-Control': 'no-store', ...SECURITY_HEADERS },
    });
  } catch {
    return json(502, { error: 'upstream unreachable' });
  }
}

const TEST_TYPES = { html: 'text/html; charset=utf-8', json: 'application/json', exe: 'application/vnd.microsoft.portable-executable', zip: 'application/zip' };

async function testFile(request, env, name) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: SECURITY_HEADERS });
  const key = name === '' ? 'index.html' : name;
  // plain file names only: no folders, no way out of the test files
  const ext = /^[\w.-]+\.(html|json|exe|zip)$/.exec(key)?.[1];
  if (!ext || !env.TEST_FILES) return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
  const object = await env.TEST_FILES.get(key);
  if (!object) return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
  const headers = { 'Content-Type': TEST_TYPES[ext], 'Content-Length': String(object.size), 'Cache-Control': 'no-cache', ETag: object.httpEtag, ...SECURITY_HEADERS };
  if (ext === 'exe' || ext === 'zip') headers['Content-Disposition'] = `attachment; filename="${key}"`;
  return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}

// Access's signed token on every request it let through. ctx.access is NOT used: a Worker with static assets runs behind Cloudflare's
// asset router, which never passes ctx.access on (found live 2026-10-05: always undefined), so the token is verified here instead --
// signature against the team's published keys, issuer, this app's audience tag and expiry. Anything missing or wrong is refused.
let certCache = { at: 0, keys: null };
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function teamKeys(team, force) {
  if (!force && certCache.keys && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('certs unavailable');
  certCache = { at: Date.now(), keys: (await res.json()).keys ?? [] };
  return certCache.keys;
}

async function verifyAccess(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
    if (header.alg !== 'RS256') return null;
    let jwk = (await teamKeys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
    // keys rotate: one refetch for a key id we have not seen
    if (!jwk) jwk = (await teamKeys(env.ACCESS_TEAM_DOMAIN, true)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const now = Math.floor(Date.now() / 1000);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== env.ACCESS_TEAM_DOMAIN || !aud.includes(env.ACCESS_AUD) || !(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null;
    return claims;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const claims = await verifyAccess(request, env);
    if (!claims) return new Response('Sign-in required.', { status: 403, headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } });

    const { pathname } = new URL(request.url);
    if (pathname === '/test') return Response.redirect(new URL('/test/', request.url).toString(), 301);
    if (pathname.startsWith('/test/')) return testFile(request, env, pathname.slice('/test/'.length));

    // Everything else is for a signed-in person. A service token (the Test app) has no email.
    if (!claims.email) return new Response('Sign-in required.', { status: 403, headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } });

    if (pathname.startsWith('/api/')) return api(request, env, pathname.slice('/api'.length));

    const asset = await env.ASSETS.fetch(request);
    const res = new Response(asset.body, asset);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    // Hashed build files can be cached for good; the page shell, manifest and service worker must revalidate so updates show up.
    res.headers.set('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    return res;
  },
};
