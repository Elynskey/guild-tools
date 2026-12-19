import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('./simcTools.cjs');

describe('parseUnknownItems', () => {
  it('collects every item id SimC says it cannot find, once', () => {
    const text = 'Trivial: Player X unable to download item id=281029 information from Blizzard, reason: The document is empty.\nTrivial: Player X unable to download item id=281029 information from Blizzard\nTrivial: Player X unable to download item id=281235 information from Blizzard';
    expect([...T.parseUnknownItems(text)].sort()).toEqual([281029, 281235]);
  });
  it('is empty for clean output', () => expect(T.parseUnknownItems('Simulating...').size).toBe(0));
});

describe('parseVersionLine / buildsMatch', () => {
  const line = 'Nothing to sim! SimulationCraft 1210-01 for World of Warcraft 12.1.0.69933 Live (hotfix 2026-10-07/69933)';
  it('reads the SimC version and game build', () => {
    expect(T.parseVersionLine(line)).toMatchObject({ simc: '1210-01', wowBuild: '12.1.0.69933', build: 69933, environment: 'Live', hotfix: '2026-10-07/69933' });
    expect(T.parseVersionLine('garbage')).toBeNull();
  });
  it('treats a different game build as a mismatch, even within the same patch', () => {
    expect(T.buildsMatch('12.1.0.69933', '12.1.0.69933')).toBe(true);
    expect(T.buildsMatch('12.1.0.69933', '12.1.5.70340')).toBe(false);
    expect(T.buildsMatch(null, '12.1.5.70340')).toBe(false);
  });
});

describe('parseNightlyListing', () => {
  const html = '<tr><td><a href="simc-1205.01.ac79c0f-win64.7z">x</a></td><td align="right">2026-08-11 04:16  </td></tr><tr><td><a href="simc-1210.01.eaf8c46-win64.7z">x</a></td><td align="right">2026-10-13 07:20  </td></tr><tr><td><a href="simc-1210.01.eaf8c46-winarm64.7z">x</a></td><td align="right">2026-10-13 07:21  </td></tr><tr><td><a href="simc-1210-01-macos-af.dmg">x</a></td><td>2026-10-13 07:20</td></tr>';
  it('lists only Windows x64 archives, newest first (not ARM or macOS)', () => {
    const l = T.parseNightlyListing(html);
    expect(l.map((x) => x.file)).toEqual(['simc-1210.01.eaf8c46-win64.7z', 'simc-1205.01.ac79c0f-win64.7z']);
  });
});

describe('updateSimc', () => {
  let root;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'simc-up-')); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const listingHtml = '<tr><td><a href="simc-1210.01.aaa-win64.7z">x</a></td><td>2026-10-13 07:20</td></tr>';

  it('does not throw on a network problem and keeps the installed build', async () => {
    const r = await T.updateSimc({ root, fetchImpl: async () => { throw new Error('offline'); } });
    expect(r.updated).toBe(false);
    expect(r.error).toMatch(/offline/);
  });
  it('reports a failed update (bad archive) without throwing', async () => {
    const fetchImpl = async (url) => (url.endsWith('/') ? { ok: true, text: async () => listingHtml } : { ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
    const r = await T.updateSimc({ root, fetchImpl, extract: () => {} });
    expect(r.updated).toBe(false);
    expect(r.error).toMatch(/did not contain simc.exe/);
  });
  it('does nothing when the newest build is already installed, and points current.json at it', async () => {
    const dir = path.join(root, '.cache', 'simc', 'simc-1210.01.aaa-win64');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'simc.exe'), '');
    const r = await T.updateSimc({ root, fetchImpl: async () => ({ ok: true, text: async () => listingHtml }) });
    expect(r.updated).toBe(false);
    expect(r.current).toBe('simc-1210.01.aaa-win64');
    expect(JSON.parse(fs.readFileSync(path.join(root, '.cache', 'simc', 'current.json'), 'utf8')).dir).toBe('simc-1210.01.aaa-win64');
    expect(T.resolveSimc(root)).toBe(path.join(dir, 'simc.exe'));
  });
});
