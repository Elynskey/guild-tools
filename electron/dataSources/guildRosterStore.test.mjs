import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let dir;
let store;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 8, 27);

const row = (id, name, rank = 6) => ({ id, name, realm: 'the-scryers', level: 90, classId: 1, class: 'Warrior', raceId: 2, race: 'Orc', rank });

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-roster-'));
  process.env.DATA_DIR = dir;
  vi.resetModules();
  store = await import('./guildRosterStore.cjs');
});

afterEach(() => {
  delete process.env.DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

function scan(at, rows) {
  const prevMeta = store.listSnapshots().at(-1);
  const prev = prevMeta ? store.loadSnapshot(prevMeta.id) : null;
  const snap = store.addSnapshot(at, rows);
  return { snap, ...store.applySnapshot(snap, prev) };
}

function edit(id, fields) {
  const members = store.loadMembers();
  Object.assign(members[id], fields);
  store.saveMembers(members);
}

describe('snapshots and events', () => {
  it('labels the first snapshot the baseline, with first-seen meaning "on or before"', () => {
    const { snap, events } = scan(NOW - 10 * DAY, [row(1, 'Aa'), row(2, 'Bb')]);
    expect(snap.label).toBe('baseline');
    expect(events).toEqual([]);
    expect(store.loadMembers()[1]).toMatchObject({ firstSeenBasis: 'baseline', firstSeenAt: NOW - 10 * DAY, isAlt: false, status: 'active', parseSource: null, linkedMain: null });
  });

  it('writes join, leave and rank_change, and never deletes anyone who left', () => {
    scan(NOW - 10 * DAY, [row(1, 'Aa'), row(2, 'Bb', 6)]);
    const { events, snap } = scan(NOW, [row(2, 'Bb', 5), row(3, 'Cc')]);
    expect(snap.label).toBeNull();
    expect(events.map((e) => [e.type, e.memberId])).toEqual([
      ['rank_change', 2],
      ['join', 3],
      ['leave', 1],
    ]);
    expect(events[0]).toMatchObject({ fromRank: 6, toRank: 5, snapshotId: 2, previousSnapshotId: 1 });
    const members = store.loadMembers();
    expect(members[1]).toMatchObject({ inGuild: false, leftAt: NOW });
    expect(members[3].firstSeenBasis).toBe('observed');
  });

  it('treats a rename (same character id) as the same member', () => {
    scan(NOW - DAY, [row(1, 'Old')]);
    const { events } = scan(NOW, [row(1, 'New')]);
    expect(events).toEqual([]);
    expect(store.loadMembers()[1].name).toBe('New');
  });
});

describe('visibility rule', () => {
  beforeEach(() => {
    scan(NOW - DAY, [row(1, 'MainOld'), row(2, 'MainNull'), row(3, 'AltOld'), row(4, 'AltNull'), row(5, 'AltRecent'), row(6, 'AltEstimate'), row(7, 'Keeper')]);
    edit(1, { lastLoginTimestamp: NOW - 400 * DAY });
    edit(3, { isAlt: true, lastLoginTimestamp: NOW - 91 * DAY });
    edit(4, { isAlt: true, statusFlag: 'unresolved' });
    edit(5, { isAlt: true, lastLoginTimestamp: NOW - 5 * DAY });
    edit(6, { isAlt: true, statusFlag: 'unresolved', lastOnlineEstimate: NOW - 10 * DAY });
    edit(7, { status: 'retained', lastLoginTimestamp: NOW - 900 * DAY });
  });

  it('hides only alts whose last activity is old or unknown; mains always show', () => {
    const visible = store.listRoster({ now: NOW }).map((m) => m.name).sort();
    expect(visible).toEqual(['AltEstimate', 'AltRecent', 'Keeper', 'MainNull', 'MainOld']);
  });

  it('uses the addon estimate only when the API has no login, and marks it approximate', () => {
    const m = store.listRoster({ now: NOW }).find((x) => x.name === 'AltEstimate');
    expect(m.lastActivity).toEqual({ at: NOW - 10 * DAY, source: 'addon', approximate: true });
    expect(m.unresolved).toBe(false);
  });

  it('keeps retained members visible but never flags them inactive', () => {
    const byName = Object.fromEntries(store.listRoster({ now: NOW }).map((m) => [m.name, m]));
    expect(byName.Keeper.inactive).toBe(false);
    expect(byName.MainOld.inactive).toBe(true);
  });

  it('counts everything for the admin view, including people who left', () => {
    scan(NOW, [row(1, 'MainOld'), row(2, 'MainNull'), row(3, 'AltOld'), row(4, 'AltNull'), row(5, 'AltRecent'), row(6, 'AltEstimate')]);
    const { counts, members } = store.adminRoster({ now: NOW });
    expect(counts).toEqual({ total: 6, visible: 4, hiddenAlts: 2, retained: 0, unresolved: 1, left: 1 });
    expect(members).toHaveLength(7);
  });
});

describe('rank map', () => {
  it('seeds 0 = Guild Master, adds placeholders, and renames', () => {
    expect(store.ensureRankPlaceholders([0, 3, 7])).toEqual({ 0: 'Guild Master', 3: 'Rank 3', 7: 'Rank 7' });
    expect(store.setRankName(3, '  Officer Banker ')[3]).toBe('Officer Banker');
    expect(() => store.setRankName(12, 'x')).toThrow();
    expect(() => store.setRankName(2, ' ')).toThrow();
  });
});
