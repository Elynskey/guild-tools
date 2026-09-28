// The Test build's own update check. It can't use the real app's manifest (updateCheck.cjs): that points at the real installer, which
// installs over the regular Guild Tools. Instead it reads manifest.json from the Test downloads page that
// scripts/publish-test-build.mjs publishes. That page is only reachable on the tailnet, so off the tailnet this quietly finds nothing.
//
// Test builds reuse the real version number, so "newer" means a later build ID: the ISO timestamp scripts/dist-test.mjs stamps into
// both the app (proxyConfig.generated.cjs BUILD_ID) and the installer's entry in the manifest.
const TEST_PAGE_URL = 'https://mct-vps.__TAILNET__.ts.net/guild/test/';

/**
 * @param {string | null | undefined} currentBuildId this app's BUILD_ID; without one (a dev run) there is nothing to compare, so null
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ version: string, releaseUrl: string, sha256: string, installerUrl: string, builtAt: string | null, isTestBuild: true } | null>}
 */
async function checkForTestUpdate(currentBuildId, fetchImpl = fetch) {
  if (!currentBuildId) return null;
  try {
    const res = await fetchImpl(`${TEST_PAGE_URL}manifest.json`, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(8000) });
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
      releaseUrl: TEST_PAGE_URL,
      sha256: String(installer.sha256),
      installerUrl: `${TEST_PAGE_URL}${installer.file}`,
      builtAt: installer.builtAt ?? null,
      isTestBuild: true,
    };
  } catch (err) {
    console.warn('[update] Test page check failed (non-fatal):', err.message);
    return null;
  }
}

module.exports = { checkForTestUpdate, TEST_PAGE_URL };
