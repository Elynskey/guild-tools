// The Test build's own update check. It can't use the real app's manifest (updateCheck.cjs): that points at the real installer, which
// installs over the regular Guild Tools. Instead it reads manifest.json from the Test downloads page that
// scripts/publish-test-build.mjs publishes. That page is behind the officer sign-in on Cloudflare (web/cloudflare, /test/), which this
// app passes with an Access service token baked into Test builds only; a Test build from before that move still reads the old
// tailnet-only page. If the page can't be reached, this quietly finds nothing.
//
// Test builds reuse the real version number, so "newer" means a later build ID: the ISO timestamp scripts/dist-test.mjs stamps into
// both the app (proxyConfig.generated.cjs BUILD_ID) and the installer's entry in the manifest.
const { getProxyConfig } = require('./proxyConfig.cjs');

/**
 * The Test page's address and the headers every request to it needs (the service token, when this build has one). The address only
 * ever comes from the build's config (TEST_PAGE_URL in .env.proxy): with none, url is null and there is nothing to check. Test builds
 * from before the Cloudflare move carry the old tailnet address in their own code; it is not kept here because this repo is public.
 */
function getTestPage(config = getProxyConfig()) {
  const url = config.testPageUrl || null;
  const headers = config.accessClientId && config.accessClientSecret ? { 'CF-Access-Client-Id': config.accessClientId, 'CF-Access-Client-Secret': config.accessClientSecret } : {};
  return { url: url && (url.endsWith('/') ? url : `${url}/`), headers };
}

/**
 * @param {string | null | undefined} currentBuildId this app's BUILD_ID; without one (a dev run) there is nothing to compare, so null
 * @param {typeof fetch} [fetchImpl]
 * @param {{ url: string, headers: Record<string, string> }} [page]
 * @returns {Promise<{ version: string, releaseUrl: string, sha256: string, installerUrl: string, builtAt: string | null, isTestBuild: true } | null>}
 */
async function checkForTestUpdate(currentBuildId, fetchImpl = fetch, page = getTestPage()) {
  if (!currentBuildId || !page?.url) return null;
  try {
    const res = await fetchImpl(`${page.url}manifest.json`, { headers: { 'Cache-Control': 'no-cache', ...page.headers }, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    const installer = data?.installer;
    if (!data?.version || !installer?.file || !installer.sha256 || !installer.buildId) return null;
    // ISO timestamps from the same clock compare correctly as strings
    if (!(String(installer.buildId) > String(currentBuildId))) return null;
    // only a plain file name, so the download can never leave the Test page
    if (!/^[\w.-]+\.exe$/.test(installer.file)) return null;
    return {
      version: String(data.version),
      releaseUrl: page.url,
      sha256: String(installer.sha256),
      installerUrl: `${page.url}${installer.file}`,
      builtAt: installer.builtAt ?? null,
      isTestBuild: true,
    };
  } catch (err) {
    console.warn('[update] Test page check failed (non-fatal):', err.message);
    return null;
  }
}

module.exports = { checkForTestUpdate, getTestPage };
