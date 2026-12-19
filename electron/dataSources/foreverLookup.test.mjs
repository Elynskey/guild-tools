import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildIndex, findCharacter, normalizeAddonData, attunementReport } = require('./foreverLookup.cjs');
const { loadIndex } = require('../../scripts/forever-lookup.cjs');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-10T00:00:00Z');

const rosterOf = (members) => ({ exportedAt: NOW - DAY, members });
const rosterMember = (name, extra = {}) => ({ name, level: 12, class: 'PALADIN', rank: 'Member', rankIndex: 3, note: '', online: false, lastOnlineAt: NOW - 2 * DAY, ...extra });
const item = (itemId, ilvl, extra = {}) => ({ itemId, name: `Item ${itemId}`, ilvl, enchantId: null, gemIds: [], ...extra });

describe('foreverLookup', () => {
  it('finds a guildmate from the roster alone, whatever the capitals', () => {
    const idx = buildIndex({ roster: rosterOf([rosterMember('Zarnok Darkfear', { level: 31, class: 'WARRIOR', note: 'Odarn' })]), now: NOW });
    const r = findCharacter(idx, 'zarnok DARKFEAR');
    expect(r.found).toBe(true);
    expect(r.character).toMatchObject({ name: 'Zarnok Darkfear', level: 31, class: 'WARRIOR', rank: 'Member', note: 'Odarn' });
    expect(Object.keys(r.character.sources)).toEqual(['roster']);
    expect(r.character.gear).toBeNull();
  });

  it('says plainly when a character is not found, and suggests close names', () => {
    const idx = buildIndex({ roster: rosterOf([rosterMember('Zarnok Darkfear'), rosterMember('Zarnak Darkfear'), rosterMember('Tofu Melf')]), now: NOW });
    const r = findCharacter(idx, 'Zarnuk Darkfear');
    expect(r.found).toBe(false);
    expect(r.suggestions.slice(0, 2).sort()).toEqual(['Zarnak Darkfear', 'Zarnok Darkfear']);
    expect(findCharacter(idx, 'Nobody Atall').suggestions).toEqual([]);
  });

  it('matches a first name alone only when it is unambiguous', () => {
    const idx = buildIndex({ roster: rosterOf([rosterMember('Tofu Melf'), rosterMember('Patty Melf'), rosterMember('Inwe Swiftwind')]), now: NOW });
    expect(findCharacter(idx, 'Inwe').character.name).toBe('Inwe Swiftwind');
    const many = findCharacter(idx, 'Melf');
    expect(many.found).toBe(false);
    expect(many.suggestions.sort()).toEqual(['Patty Melf', 'Tofu Melf']);
  });

  it('a character who is not in the roster still appears from a self export', () => {
    const idx = buildIndex({ characterExports: { 'Elishan Lynrel': { name: 'Elishan Lynrel', level: 10, class: 'DRUID', race: 'Windshaper Skyborne', at: NOW - DAY, averageItemLevel: 8, items: { head: item(1, 8) } } }, now: NOW });
    const c = findCharacter(idx, 'Elishan Lynrel').character;
    expect(c).toMatchObject({ level: 10, class: 'DRUID', race: 'Windshaper Skyborne' });
    expect(c.gear.source).toBe('self');
    expect(c.gear.items.head.itemId).toBe(1);
    expect(c.rank).toBeNull();
  });

  it('newer facts win: a self export after the roster export updates the level', () => {
    const idx = buildIndex({
      roster: rosterOf([rosterMember('Elishan Lynrel', { level: 10 })]),
      characterExports: { 'Elishan Lynrel': { name: 'Elishan Lynrel', level: 14, class: 'DRUID', at: NOW, items: {} } },
      now: NOW,
    });
    expect(findCharacter(idx, 'Elishan Lynrel').character.level).toBe(14);
    const older = buildIndex({
      roster: rosterOf([rosterMember('Elishan Lynrel', { level: 10 })]),
      characterExports: { 'Elishan Lynrel': { name: 'Elishan Lynrel', level: 8, class: 'DRUID', at: NOW - 5 * DAY, items: {} } },
      now: NOW,
    });
    expect(findCharacter(older, 'Elishan Lynrel').character.level).toBe(10);
  });

  it('gear comes from the newest of the self export, the raid snapshot and the API', () => {
    const base = { characterExports: { 'A B': { name: 'A B', level: 60, class: 'MAGE', at: NOW - 3 * DAY, items: { head: item(1, 100) } } } };
    const raid = [{ at: NOW - DAY, by: 'Officer One', members: [{ name: 'A B', level: 60, class: 'MAGE', items: { head: item(2, 110) } }], skipped: [] }];
    let c = findCharacter(buildIndex({ ...base, raidSnapshots: raid, now: NOW }), 'A B').character;
    expect(c.gear.source).toBe('raid');
    expect(c.gear.items.head.itemId).toBe(2);
    expect(c.gear.by).toBe('Officer One');
    const api = { 'A B': { name: 'A B', level: 60, class: 'MAGE', at: NOW, items: { head: item(3, 120) } } };
    c = findCharacter(buildIndex({ ...base, raidSnapshots: raid, api, now: NOW }), 'A B').character;
    expect(c.gear.source).toBe('api');
    expect(c.gear.items.head.itemId).toBe(3);
    expect(Object.keys(c.sources).sort()).toEqual(['api', 'raid', 'self']);
  });

  it('uses the latest raid snapshot that actually saw the character', () => {
    const raids = [
      { at: NOW - 2 * DAY, by: 'O', members: [{ name: 'A B', level: 60, class: 'MAGE', items: { head: item(1, 100) } }], skipped: [] },
      { at: NOW - DAY, by: 'O', members: [{ name: 'C D', level: 60, class: 'MAGE', items: {} }], skipped: [{ name: 'A B', reason: 'out of range' }] },
    ];
    const c = findCharacter(buildIndex({ raidSnapshots: raids, now: NOW }), 'A B').character;
    expect(c.gear.items.head.itemId).toBe(1);
    expect(c.gear.asOf).toBe(NOW - 2 * DAY);
  });

  it('works out the average item level and flags gear older than a week as stale', () => {
    const idx = buildIndex({ characterExports: { 'A B': { name: 'A B', level: 60, class: 'MAGE', at: NOW - 9 * DAY, items: { head: item(1, 100), chest: item(2, 120) } } }, now: NOW });
    const c = findCharacter(idx, 'A B').character;
    expect(c.gear.averageItemLevel).toBe(110);
    expect(c.gear.ageDays).toBe(9);
    expect(c.gear.stale).toBe(true);
  });

  it('lists the slots with no enchant (not every slot can take one, so this is a list to look at, not a verdict)', () => {
    const idx = buildIndex({ characterExports: { 'A B': { name: 'A B', level: 60, class: 'MAGE', at: NOW, items: { head: item(1, 100), chest: item(2, 100, { enchantId: 55, gemIds: [7] }) } } }, now: NOW });
    const g = findCharacter(idx, 'A B').character.gear;
    expect(g.unenchanted).toEqual(['head']);
    expect(g.itemCount).toBe(2);
  });

  it('never carries an officer note or any unknown field through', () => {
    const idx = buildIndex({ roster: rosterOf([rosterMember('A B', { officerNote: 'SECRET' })]), now: NOW });
    expect(JSON.stringify(findCharacter(idx, 'A B'))).not.toContain('SECRET');
  });

  it("converts the addon's timestamps (seconds, from time()) to milliseconds, and leaves milliseconds alone", () => {
    const out = normalizeAddonData({
      characterExports: { 'A B': { name: 'A B', at: 1793000000, items: {} }, 'C D': { name: 'C D', at: 1793000000000, items: {} } },
      raidSnapshots: [{ at: 1793000100, members: [] }],
    });
    expect(out.characterExports['A B'].at).toBe(1793000000 * 1000);
    expect(out.characterExports['C D'].at).toBe(1793000000000);
    expect(out.raidSnapshots[0].at).toBe(1793000100 * 1000);
  });

  it('loads the addon saved variables with correct ages (the first real run said 20744 days ago)', () => {
    const exportedAt = Math.floor(Date.now() / 1000) - 3600; // an hour ago, in seconds, as the addon writes it
    const source = `GuildToolsLootTestDB = {
      ["characterExports"] = { ["A B"] = { ["name"] = "A B", ["level"] = 10, ["class"] = "DRUID", ["at"] = ${exportedAt},
        ["items"] = { ["head"] = { ["itemId"] = 1, ["ilvl"] = 9 } } } },
      ["raidGear"] = { { ["at"] = ${exportedAt}, ["by"] = "A B", ["members"] = { { ["name"] = "A B", ["level"] = 10, ["class"] = "DRUID", ["items"] = { ["head"] = { ["itemId"] = 1, ["ilvl"] = 9 } } } }, ["skipped"] = {} } },
    }`;
    const { index, counts } = loadIndex(source);
    const c = findCharacter(index, 'A B').character;
    expect(counts).toMatchObject({ self: 1, raid: 1 });
    expect(c.gear.ageDays).toBe(0);
    expect(c.gear.stale).toBe(false);
  });

  describe('attunement (Onyxia needs the Drakefire Amulet in the bags of every raider)', () => {
    const att = (found, scanned = true) => ({ scanned, checked: ['Drakefire Amulet'], found });
    const self = (name, attunement) => [name, { name, level: 60, class: 'MAGE', at: NOW - DAY, items: {}, ...(attunement ? { attunement } : {}) }];
    const exportsOf = (...pairs) => Object.fromEntries(pairs);

    it('says yes, no or unknown from the latest self export', () => {
      const idx = buildIndex({
        characterExports: exportsOf(self('A B', att({ 'Drakefire Amulet': { itemId: 16309, count: 1 } })), self('C D', att({})), self('E F', att({}, false)), self('G H', null)),
        now: NOW,
      });
      expect(findCharacter(idx, 'A B').character.attunement.checks['Drakefire Amulet']).toBe(true);
      expect(findCharacter(idx, 'C D').character.attunement.checks['Drakefire Amulet']).toBe(false);
      expect(findCharacter(idx, 'E F').character.attunement.checks['Drakefire Amulet']).toBeNull(); // the addon could not look at the bags
      expect(findCharacter(idx, 'G H').character.attunement).toBeNull(); // an older export without the check
    });

    it('carries how old the answer is', () => {
      const idx = buildIndex({ characterExports: { 'A B': { name: 'A B', level: 60, class: 'MAGE', at: NOW - 9 * DAY, items: {}, attunement: att({}) } }, now: NOW });
      const a = findCharacter(idx, 'A B').character.attunement;
      expect(a.ageDays).toBe(9);
      expect(a.stale).toBe(true);
    });

    it('reports who has the item, who does not, and who is unknown (guildmates with no self export are unknown)', () => {
      const idx = buildIndex({
        roster: rosterOf([rosterMember('A B'), rosterMember('C D'), rosterMember('E F'), rosterMember('Z Z')]),
        characterExports: exportsOf(self('A B', att({ 'Drakefire Amulet': { itemId: 16309, count: 1 } })), self('C D', att({})), self('E F', att({}, false))),
        now: NOW,
      });
      expect(attunementReport(idx, 'Drakefire Amulet')).toEqual({ item: 'Drakefire Amulet', yes: ['A B'], no: ['C D'], unknown: ['E F', 'Z Z'] });
    });
  });

  it('is a pure module: no store, proxy or network', () => {
    const src = require('node:fs').readFileSync(new URL('./foreverLookup.cjs', import.meta.url), 'utf8');
    expect(src).not.toMatch(/guildRosterStore|writeFile|saveMembers|proxyClient|fetch\(/);
  });
});
