import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { checkForTestUpdate, TEST_PAGE_URL } = require('./testUpdateCheck.cjs');

const manifest = (installer = {}) => ({
  version: '1.1.7',
  installer: { file: 'Guild-Tools-TEST-Setup-1.1.7.exe', sha256: 'abc123', builtAt: '2026-09-28T02:45:00.000Z', buildId: '2026-09-28T02:40:00.000Z', ...installer },
});
const fakeFetch = (body, ok = true) => async () => ({ ok, json: async () => body });

describe('checkForTestUpdate', () => {
  it('offers a build with a later build ID, downloaded from the Test page', async () => {
    const info = await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest()));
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
    expect(await checkForTestUpdate('2026-09-28T02:40:00.000Z', fakeFetch(manifest()))).toBeNull();
    expect(await checkForTestUpdate('2026-09-29T00:00:00.000Z', fakeFetch(manifest()))).toBeNull();
  });

  it('finds nothing without a local build ID, a remote build ID or a checksum', async () => {
    expect(await checkForTestUpdate(null, fakeFetch(manifest()))).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ buildId: undefined })))).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ sha256: undefined })))).toBeNull();
  });

  it('refuses an installer name that is not a plain file on the Test page', async () => {
    for (const file of ['../evil.exe', 'https://example.com/x.exe', 'sub/x.exe', 'x.msi']) {
      expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch(manifest({ file })))).toBeNull();
    }
  });

  it('finds nothing when the page is unreachable (off the tailnet) or errors', async () => {
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', async () => { throw new Error('ENOTFOUND'); })).toBeNull();
    expect(await checkForTestUpdate('2026-09-27T10:00:00.000Z', fakeFetch({}, false))).toBeNull();
  });
});
