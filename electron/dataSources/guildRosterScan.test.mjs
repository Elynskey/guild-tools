import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let dir;
let scanner;
let store;
const guild = { name: 'Casual Raid Days', realm: 'The Scryers', region: 'us' };
const NOW = Date.UTC(2026, 8, 27);

const rosterBody = (ids) => ({
  members: ids.map((id) => ({ rank: id % 8, character: { id, name: `Char${id}`, level: 90, realm: { slug: 'the-scryers' }, playable_class: { id: 1 }, playable_race: { id: 2 } } })),
});

const json = (status, body, headers = {}) => ({ ok: status === 200, status, statusText: '', headers: { get: (k) => headers[k] ?? null }, json: async () => body });

/** A fake Blizzard: roster of `ids`; profile responses from `profile(id, callNo)`. */
function fakeBlizzard(ids, profile) {
  const calls = {};
  const fetchImpl = vi.fn(async (url) => {
    if (url.includes('playable-class')) return json(200, { classes: [{ id: 1, name: 'Warrior' }] });
    if (url.includes('playable-race')) return json(200, { races: [{ id: 2, name: 'Orc' }] });
    if (url.includes('/roster')) return json(200, rosterBody(ids));
    const id = Number(url.match(/char(\d+)\?/)[1]);
    calls[id] = (calls[id] ?? 0) + 1;
    return profile(id, calls[id]);
  });
  return fetchImpl;
}

const okProfile = (id) => json(200, { last_login_timestamp: NOW - id * 1000, equipped_item_level: 700 + id, active_spec: { name: 'Arms' }, character_class: { name: 'Warrior' }, race: { name: 'Orc' } });
const opts = (fetchImpl, extra = {}) => ({ fetchImpl, sleepImpl: async () => {}, gapMs: 0, token: async () => 'token', now: () => NOW, logger: { log() {}, error() {} }, ...extra });

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-rscan-'));
  process.env.DATA_DIR = dir;
  vi.resetModules();
  scanner = await import('./guildRosterScan.cjs');
  store = await import('./guildRosterStore.cjs');
});

afterEach(() => {
  delete process.env.DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('runRosterScan', () => {
  it('stores every member and their profile, with a 404 as unresolved rather than an error', async () => {
    const fetchImpl = fakeBlizzard([1, 2, 3], (id) => (id === 2 ? json(404, {}) : okProfile(id)));
    const { scan, snapshot } = await scanner.runRosterScan(guild, opts(fetchImpl));
    expect(snapshot).toMatchObject({ id: 1, label: 'baseline', memberCount: 3 });
    expect(scan).toMatchObject({ scanned: 3, unresolved: 1, errors: [] });
    const m = store.loadMembers();
    expect(Object.keys(m)).toHaveLength(3);
    expect(m[1]).toMatchObject({ class: 'Warrior', race: 'Orc', itemLevel: 701, activeSpec: 'Arms', lastLoginTimestamp: NOW - 1000, statusFlag: null, rank: 1 });
    expect(m[2]).toMatchObject({ lastLoginTimestamp: null, statusFlag: 'unresolved', lastScannedAt: NOW });
  });

  it('retries 429 and 5xx, then succeeds', async () => {
    const fetchImpl = fakeBlizzard([1], (id, n) => (n === 1 ? json(429, {}, { 'retry-after': '1' }) : n === 2 ? json(503, {}) : okProfile(id)));
    const { scan } = await scanner.runRosterScan(guild, opts(fetchImpl));
    expect(scan).toMatchObject({ scanned: 1, errors: [] });
  });

  it('records a character that keeps failing as an error and keeps them pending', async () => {
    const fetchImpl = fakeBlizzard([1, 2], (id) => (id === 1 ? json(500, {}) : okProfile(id)));
    const { scan } = await scanner.runRosterScan(guild, opts(fetchImpl));
    expect(scan.errors.map((e) => e.name)).toEqual(['Char1']);
    expect(scan.pending).toEqual(['1']);
    expect(store.loadMembers()[1].lastScannedAt).toBeNull();
  });

  it('resumes an unfinished scan without taking a new snapshot', async () => {
    const fetchImpl = fakeBlizzard([1, 2], okProfile);
    await scanner.runRosterScan(guild, opts(fetchImpl));
    store.saveScanState({ ...store.loadScanState(), finishedAt: null, pending: ['2'], scanned: 1 });
    const { snapshot, scan } = await scanner.runRosterScan(guild, opts(fetchImpl));
    expect(snapshot).toBeNull();
    expect(store.listSnapshots()).toHaveLength(1);
    expect(scan.scanned).toBe(2);
  });

  it('skips profiles read within the cache window unless forced, but still snapshots', async () => {
    const fetchImpl = fakeBlizzard([1, 2], okProfile);
    await scanner.runRosterScan(guild, opts(fetchImpl));
    const again = await scanner.runRosterScan(guild, opts(fetchImpl));
    expect(again.scan).toMatchObject({ cached: 2, scanned: 0 });
    expect(store.listSnapshots()).toHaveLength(2);
    const forced = await scanner.runRosterScan(guild, opts(fetchImpl, { force: true }));
    expect(forced.scan.scanned).toBe(2);
  });
});
