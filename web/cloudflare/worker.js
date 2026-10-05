// Guild Tools phone page on Cloudflare Workers -- the same job web/deploy/guild-tools-web.conf does on the VPS.
//
// Every request, the page's own files included, must have passed Cloudflare Access (the officer login). With Access off or
// misconfigured, ctx.access is undefined and this answers 403 for everything: nothing is ever served unprotected.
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

export default {
  async fetch(request, env, ctx) {
    if (!ctx.access) return new Response('Sign-in required.', { status: 403, headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } });

    const { pathname } = new URL(request.url);
    if (pathname === '/test') return Response.redirect(new URL('/test/', request.url).toString(), 301);
    if (pathname.startsWith('/test/')) return testFile(request, env, pathname.slice('/test/'.length));

    // Everything else is for a signed-in person. A service token (the Test app) has no email.
    const identity = await ctx.access.getIdentity().catch(() => null);
    if (!identity?.email) return new Response('Sign-in required.', { status: 403, headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } });

    if (pathname.startsWith('/api/')) return api(request, env, pathname.slice('/api'.length));

    const asset = await env.ASSETS.fetch(request);
    const res = new Response(asset.body, asset);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
    // Hashed build files can be cached for good; the page shell, manifest and service worker must revalidate so updates show up.
    res.headers.set('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    return res;
  },
};
