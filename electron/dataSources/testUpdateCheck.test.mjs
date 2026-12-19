import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { checkForTestUpdate, getTestPage } = require('./testUpdateCheck.cjs');
const TEST_PAGE_URL = 'https://test-page.example/guild/test/';
const testPage = { url: TEST_PAGE_URL, headers: {} };

const manifest = (installer = {}) => ({
  version: '1.1.7',
  installer: { file: 'Guild-Tools-TEST-Setup-1.1.7.exe', sha256: 'abc123', builtAt: '2026-09-28T02:45:00.000Z', buildId: '2026-09-28T02:40:00.000Z', ...installer },
});
const fakeFetch = (body, ok = true) => async () => ({ ok, json: async () => body });

describe('checkForTestUpdate', () => {
  it('offers a build with a later build ID, downloaded from the Test page', async () => {
    const info = await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest()), testPage);
    expect(info).toEqual({
      version: '1.1.7',
      releaseUrl: TEST_PAGE_URL,
      sha256: 'abc123',
      installerUrl: `${TEST_PAGE_URL}Guild-Tools-TEST-Setup-1.1.7.exe`,
      builtAt: '2026-09-28T02:45:00.000Z',
      isTestBuild: true,
    });
  });

  it('ignores the same or an older build', async () => {
    expect(await checkForTestUpdate('2026-09-28T02:40:00.000Z', fakeFetch(manifest()), testPage)).toBeNull();
    expect(await checkForTestUpdate('2026-09-29T00:00:00.000Z', fakeFetch(manifest()), testPage)).toBeNull();
  });

  it('finds nothing without a local build ID, a remote build ID or a checksum', async () => {
    expect(await checkForTestUpdate(null, fakeFetch(manifest()), testPage)).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ buildId: undefined })), testPage)).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ sha256: undefined })), testPage)).toBeNull();
  });

  it('refuses an installer name that is not a plain file on the Test page', async () => {
    for (const file of ['../evil.exe', 'https://example.com/x.exe', 'sub/x.exe', 'x.msi']) {
      expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ file })), testPage)).toBeNull();
    }
  });

  it('finds nothing when the page is unreachable (off the tailnet) or errors', async () => {
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', async () => { throw new Error('ENOTFOUND'); }, testPage)).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch({}, false), testPage)).toBeNull();
  });

  it('reads the Cloudflare Test page with the service token when this build has one', async () => {
    let seen;
    const page = getTestPage({ testPageUrl: 'https://guild-tools-web.example.workers.dev/test', accessClientId: 'id.access', accessClientSecret: 'shh' });
    expect(page).toEqual({ url: 'https://guild-tools-web.example.workers.dev/test/', headers: { 'CF-Access-Client-Id': 'id.access', 'CF-Access-Client-Secret': 'shh' } });
    const info = await checkForTestUpdate('2026-09-27T10:00:00.000Z', async (url, init) => { seen = { url, init }; return { ok: true, json: async () => manifest() }; }, page);
    expect(seen.url).toBe('https://guild-tools-web.example.workers.dev/test/manifest.json');
    expect(seen.init.headers).toMatchObject({ 'CF-Access-Client-Id': 'id.access', 'CF-Access-Client-Secret': 'shh' });
    expect(seen.init.redirect).toBe('error');
    expect(info.installerUrl).toBe('https://guild-tools-web.example.workers.dev/test/Guild-Tools-TEST-Setup-1.1.7.exe');
  });

  it('has no page and no token in a build that has neither (no hard-coded fallback address)', () => {
    expect(getTestPage({})).toEqual({ url: null, headers: {} });
  });

  it('checks nothing, and asks no server, when the build has no Test page', async () => {
    let asked = false;
    const info = await checkForTestUpdate('2026-09-27T10:00:00.000Z', async () => { asked = true; throw new Error('should not fetch'); }, getTestPage({}));
    expect(info).toBeNull();
    expect(asked).toBe(false);
  });
});
