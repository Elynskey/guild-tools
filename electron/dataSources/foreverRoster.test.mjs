import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseForeverRoster, buildForeverRoster, RAID_SIZES, FOREVER_LEVEL_CAP } = require('./foreverRoster.cjs');

const DAY = 24 * 60 * 60 * 1000;
const EXPORTED_AT = 1793000000; // seconds, as the addon's time() writes it
const NOW = EXPORTED_AT * 1000 + 60_000;

const member = (name, { level = 60, cls = 'WARRIOR', rank = 3, note = '', online = false, lastOnline, officer } = {}) => `
		{
			["name"] = "${name}",
			["rankIndex"] = ${rank},
			["rankName"] = "Rank${rank}",
			["level"] = ${level},
			["class"] = "${cls}",
			["publicNote"] = "${note}",
			["online"] = ${online},${lastOnline ? `\n			["lastOnline"] = { ["years"] = 0, ["months"] = ${lastOnline.months ?? 0}, ["days"] = ${lastOnline.days ?? 0}, ["hours"] = 0 },` : ''}${officer ? `\n			["officerNote"] = "${officer}",` : ''}
		},`;

const exportSource = (members) => `
GuildToolsLootTestDB = {
	["enabled"] = true,
	["rosterExport"] = {
		["version"] = 1,
		["exportedAt"] = ${EXPORTED_AT},
		["exportedBy"] = "Elishan-Lynrel",
		["numTotal"] = ${members.length},
		["numOnline"] = 1,
		["members"] = {${members.join('')}
		},
	},
}
`;

describe('foreverRoster', () => {
  it('knows the three Forever raids and their sizes', () => {
    expect(RAID_SIZES).toEqual({ 'Barrow Deeps': 10, 'Hyjal Summit': 20, "Onyxia's Lair": 40 });
    expect(FOREVER_LEVEL_CAP).toBe(60);
  });

  it('parses the addon export from the saved variables', () => {
    const exp = parseForeverRoster(exportSource([member('Elishan Lynrel', { online: true })]));
    expect(exp.exportedBy).toBe('Elishan-Lynrel'); // the addon joins the two halves of the name with a hyphen
    expect(exp.members).toHaveLength(1);
  });

  it('throws a clear message when there is no export yet', () => {
    expect(() => parseForeverRoster('GuildToolsLootTestDB = { ["enabled"] = true }')).toThrow(/No guild roster export/);
  });

  it('builds members with name, realm, rank, level, class and the raw public note', () => {
    const r = buildForeverRoster(parseForeverRoster(exportSource([member('Elishan Lynrel', { rank: 1, cls: 'MAGE', note: 'Main', online: true })])), { now: NOW });
    expect(r.game).toBe('forever');
    expect(r.members[0].realm).toBeUndefined(); // Forever has no realms
    expect(r.exportedBy).toBe('Elishan Lynrel');
    expect(r.members[0]).toMatchObject({ name: 'Elishan Lynrel', givenName: 'Elishan', surname: 'Lynrel', rankIndex: 1, level: 60, class: 'MAGE', note: 'Main', online: true });
  });

  it('marks who is at the level cap and who was active recently (online counts as active)', () => {
    const r = buildForeverRoster(parseForeverRoster(exportSource([
      member('A Lynrel', { online: true }),
      member('B Lynrel', { lastOnline: { days: 5 } }),
      member('C Lynrel', { lastOnline: { months: 3 } }),
      member('D Lynrel', { level: 41, lastOnline: { days: 1 } }),
    ])), { now: NOW, activeDays: 30 });
    const by = Object.fromEntries(r.members.map((m) => [m.givenName, m]));
    expect(by.A).toMatchObject({ atCap: true, activeRecently: true });
    expect(by.B).toMatchObject({ atCap: true, activeRecently: true });
    expect(by.C).toMatchObject({ atCap: true, activeRecently: false });
    expect(by.D).toMatchObject({ atCap: false, activeRecently: true });
    expect(by.B.lastOnlineAt).toBeCloseTo(EXPORTED_AT * 1000 - 5 * DAY, -3);
  });

  it('a member with no last-online information is not counted as active', () => {
    const r = buildForeverRoster(parseForeverRoster(exportSource([member('E Lynrel', {})])), { now: NOW });
    expect(r.members[0].lastOnlineAt).toBeNull();
    expect(r.members[0].activeRecently).toBe(false);
  });

  it('summarises the pool that could raid now and how many of each class it has', () => {
    const list = [];
    for (let i = 0; i < 12; i++) list.push(member(`W${i} Lynrel`, { cls: 'WARRIOR', online: true }));
    list.push(member('P0 Lynrel', { cls: 'PRIEST', lastOnline: { days: 2 } }));
    list.push(member('Low Lynrel', { level: 30, online: true }));
    list.push(member('Gone Lynrel', { lastOnline: { months: 6 } }));
    const r = buildForeverRoster(parseForeverRoster(exportSource(list)), { now: NOW });
    expect(r.summary.total).toBe(15);
    expect(r.summary.atCap).toBe(14);
    expect(r.summary.ready).toBe(13);
    expect(r.summary.readyByClass).toEqual({ WARRIOR: 12, PRIEST: 1 });
  });

  it('says which raids the ready pool could fill, by headcount only', () => {
    const list = [];
    for (let i = 0; i < 13; i++) list.push(member(`W${i} Lynrel`, { online: true }));
    const r = buildForeverRoster(parseForeverRoster(exportSource(list)), { now: NOW });
    expect(r.summary.raids['Barrow Deeps']).toEqual({ size: 10, ready: 13, canFill: true, short: 0 });
    expect(r.summary.raids['Hyjal Summit']).toEqual({ size: 20, ready: 13, canFill: false, short: 7 });
    expect(r.summary.raids["Onyxia's Lair"]).toEqual({ size: 40, ready: 13, canFill: false, short: 27 });
  });

  it('never carries an officer note, even if the export had one', () => {
    const r = buildForeverRoster(parseForeverRoster(exportSource([member('F Lynrel', { online: true, officer: 'SECRET' })])), { now: NOW });
    expect(JSON.stringify(r)).not.toContain('SECRET');
  });

  it('does not touch the retail roster store (the module is pure)', () => {
    const src = require('node:fs').readFileSync(new URL('./foreverRoster.cjs', import.meta.url), 'utf8');
    expect(src).not.toMatch(/guildRosterStore|writeFile|saveMembers|proxyClient/);
  });
});
