import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let dir;
let store;
let imp;
let notes;
const DAY = 24 * 60 * 60 * 1000;
const EXPORTED_AT = 1790600000; // seconds, as the addon's time() writes it
const NOW = EXPORTED_AT * 1000 + 60_000;

const row = (id, name, realm, rank = 6) => ({ id, name, realm, level: 90, classId: 1, class: 'Warrior', raceId: 2, race: 'Orc', rank });

const SAVED_VARIABLES = `
GuildToolsLootTestDB = {
	["enabled"] = true,
	["rosterExport"] = {
	["numTotal"] = 5,
	["exportedBy"] = "Seff-TheScryers",
	["version"] = 1,
	["exportedAt"] = ${EXPORTED_AT},
	["members"] = {
		{
			["rankIndex"] = 0,
			["name"] = "Seff-TheScryers",
			["rankName"] = "Guild Officer",
			["online"] = true,
			["publicNote"] = "Main",
			["class"] = "DEMONHUNTER",
			["level"] = 90,
		}, -- [1]
		{
			["rankIndex"] = 6,
			["name"] = "Seffalt-ArgentDawn",
			["rankName"] = "Member",
			["online"] = false,
			["publicNote"] = "alt of Seff",
			["lastOnline"] = { ["years"] = 0, ["months"] = 1, ["days"] = 2, ["hours"] = 3 },
		}, -- [2]
		{
			["rankIndex"] = 7,
			["name"] = "Ghost-Kel'Thuzad",
			["rankName"] = "Initiate",
			["online"] = false,
			["publicNote"] = "",
			["lastOnline"] = { ["years"] = 1, ["months"] = 0, ["days"] = 0, ["hours"] = 0 },
		}, -- [3]
		{
			["rankIndex"] = 7,
			["name"] = "Newbie-Area52",
			["rankName"] = "Initiate",
			["online"] = true,
			["publicNote"] = "",
		}, -- [4]
	},
	},
}
`;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gt-rimport-'));
  process.env.DATA_DIR = dir;
  vi.resetModules();
  store = await import('./guildRosterStore.cjs');
  imp = await import('./guildRosterImport.cjs');
  notes = await import('./guildRosterNotes.cjs');
  const snap = store.addSnapshot(NOW - DAY, [row(1, 'Seff', 'the-scryers', 0), row(2, 'Seffalt', 'argent-dawn'), row(3, 'Ghost', 'kelthuzad', 7), row(4, 'Absent', 'area-52', 7)]);
  store.applySnapshot(snap, null);
});

afterEach(() => {
  delete process.env.DATA_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

function edit(id, fields) {
  const members = store.loadMembers();
  Object.assign(members[id], fields);
  store.saveMembers(members);
}

describe('import-roster', () => {
  it('matches by name + realm across the game and slug spellings, and records the import', () => {
    const row = imp.applyImport(imp.parseExport(SAVED_VARIABLES), { now: NOW });
    expect(row).toMatchObject({ exportedAt: EXPORTED_AT * 1000, exportedBy: 'Seff-TheScryers', gameMemberCount: 5, exported: 4, matched: 3, unmatched: ['Newbie-Area52'], notInExport: 1 });
    expect(store.loadImports()).toHaveLength(1);
    expect(store.adminRoster({ now: NOW }).lastImport.exportedAt).toBe(EXPORTED_AT * 1000);
  });

  it('stores the raw public note and an approximate last-online date', () => {
    imp.applyImport(imp.parseExport(SAVED_VARIABLES), { now: NOW });
    const m = store.loadMembers();
    expect(m[1]).toMatchObject({ publicNote: 'Main', lastOnlineEstimate: EXPORTED_AT * 1000 });
    expect(m[2].publicNote).toBe('alt of Seff');
    expect(m[2].lastOnlineEstimate).toBe(EXPORTED_AT * 1000 - 32 * DAY - 3 * 60 * 60 * 1000);
    expect(m[3].lastOnlineEstimate).toBe(EXPORTED_AT * 1000 - 365 * DAY);
    expect(m[2].lastOnlineEstimateFrom).toBe(EXPORTED_AT * 1000);
  });

  it('never sets alt/main or status (that is the note parser, later)', () => {
    imp.applyImport(imp.parseExport(SAVED_VARIABLES), { now: NOW });
    const m = store.loadMembers()[2];
    expect(m).toMatchObject({ isAlt: false, linkedMain: null, parseSource: null, status: 'active' });
  });

  it('updates rank names from the game', () => {
    imp.applyImport(imp.parseExport(SAVED_VARIABLES), { now: NOW });
    expect(store.loadRankMap()).toMatchObject({ 0: 'Guild Officer', 6: 'Member', 7: 'Initiate' });
  });

  it('prefers the API login; an unresolved member with an estimate is no longer unresolved', () => {
    edit(1, { lastLoginTimestamp: NOW - 5 * DAY });
    edit(3, { statusFlag: 'unresolved' });
    imp.applyImport(imp.parseExport(SAVED_VARIABLES), { now: NOW });
    const byId = Object.fromEntries(store.adminRoster({ now: NOW }).members.map((m) => [m.id, m]));
    expect(byId[1].lastActivity).toMatchObject({ source: 'api', at: NOW - 5 * DAY });
    expect(byId[3].lastActivity).toMatchObject({ source: 'addon', approximate: true });
    expect(byId[3].unresolved).toBe(false);
  });

  it('says so when the test addon has no roster export yet', () => {
    expect(() => imp.parseExport('GuildToolsLootTestDB = { ["enabled"] = true }')).toThrow(/No guild roster export yet/);
    expect(() => imp.parseExport('GuildToolsLootDB = {}')).toThrow(/No guild roster export yet/);
  });
});

describe('note pattern report', () => {
  const m = (name, publicNote, realm = 'the-scryers') => ({ name, realm, publicNote, inGuild: true });
  const members = [
    m('Seff', 'Main'),
    m('Seffalt', 'Alt - Seff'),
    m('Seffalt2', 'alt: SEFF'),
    m('Other', 'alt of Séff'),
    m('Poss', "Seff's alt"),
    m('Typo', 'alt of Sefff'),
    m('Bare', 'Seff'),
    m('Free', 'Joined 2019'),
    m('Empty', ''),
    m('Cafe', 'main'),
  ];

  it('groups case/spacing/punctuation variants, keeps different wordings apart, and lists typos', () => {
    const r = notes.notePatternReport(members);
    expect(r).toMatchObject({ withNote: 9, withoutNote: 1 });
    const alt = r.families.find((f) => f.family === 'Alt, with a name');
    const byPattern = Object.fromEntries(alt.groups.map((g) => [g.pattern, g]));
    expect(byPattern['alt <NAME>'].count).toBe(2);
    expect(byPattern['alt <NAME>'].variants.map((v) => v.pattern).sort()).toEqual(['alt - <NAME>', 'alt : <NAME>']);
    expect(byPattern['alt of <NAME>'].count).toBe(1); // accent-insensitive: "Séff" is Seff
    expect(byPattern['<NAME> s alt'].count).toBe(1);
    expect(byPattern['alt of <NAME?>'].count).toBe(1);
    expect(r.typos).toEqual([expect.objectContaining({ word: 'Sefff', closest: ['Seff'], distance: 1 })]);
    expect(r.families.find((f) => f.family === 'Main').count).toBe(2);
    expect(r.families.find((f) => f.family === 'Just a roster name').count).toBe(1);
    expect(r.families.find((f) => f.family === 'Other text').groups[0].pattern).toBe('joined <NUM>');
    expect(notes.formatNoteReport(r)).toContain('## Likely typos of roster names (1)');
  });
});
