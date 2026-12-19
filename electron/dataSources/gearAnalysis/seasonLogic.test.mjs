import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('./seasonLogic.cjs');

const gearEntry = (i, over = {}) => ({ id: 1000 + i, itemLevel: 300 + i, bonusIDs: [6652, 12000 + i], ...over });
const fullGear = () => Array.from({ length: 18 }, (_, i) => (i === 3 || i === 17 ? { id: 0, itemLevel: 0 } : gearEntry(i)));
const event = (over = {}) => ({ timestamp: 5000, specID: 72, gear: fullGear(), talentTree: [{ id: 1, rank: 1, nodeID: 9 }], ...over });
const report = { code: 'AAA', startTime: 1_000_000 };
const fight = { id: 3, encounterID: 3420, name: 'Sszorak', kill: true, difficulty: 4, startTime: 4000 };
const actor = { name: 'Tester', server: "Scarlet Crusade", subType: 'Warrior' };
const snap = (over = {}) => L.toSnapshot({ event: event(over.event), actor, report: { ...report, ...over.report }, fight: { ...fight, ...over.fight } });

describe('toSnapshot (profile conversion)', () => {
  it('keeps exact variant fields: item id, ilvl, bonus ids, gems, enchant', () => {
    const gear = fullGear();
    gear[0] = { id: 555, itemLevel: 321, bonusIDs: [1, 2, 3], gems: [{ id: 240898, itemLevel: 295 }], permanentEnchant: 8017, setID: 2062 };
    const s = snap({ event: { gear } });
    expect(s.gear.find((g) => g.slot === 'head')).toEqual({ slot: 'head', itemId: 555, itemLevel: 321, bonusIds: [1, 2, 3], gemIds: [240898], enchantId: 8017, setId: 2062 });
  });
  it('skips shirt, tabard and empty slots', () => {
    expect(snap().gear.map((g) => g.slot)).not.toContain(null);
    expect(snap().gear).toHaveLength(16);
  });
  it('takes spec, talents and gear from the same event with its source and absolute time', () => {
    const s = snap();
    expect(s).toMatchObject({ spec: 'Fury', role: 'dps', class: 'Warrior', source: { reportCode: 'AAA', fightId: 3, capturedAt: 1_005_000, kill: true } });
    expect(s.talents).toEqual([{ nodeId: 9, entryId: 1, rank: 1 }]);
  });
  it('distinguishes same name on different servers', () => {
    expect(L.charKey('Dunmerry', 'Area 52')).not.toBe(L.charKey('Dunmerry', 'Scarlet Crusade'));
  });
  it('returns null without a named actor', () => {
    expect(L.toSnapshot({ event: event(), actor: undefined, report, fight })).toBeNull();
  });
});

describe('profileProblems (unknown, not zero)', () => {
  it('accepts a complete profile', () => expect(L.profileProblems(snap())).toEqual([]));
  it('flags an unknown specID instead of guessing', () => expect(L.profileProblems(snap({ event: { specID: 99999 } }))).toContain('unknown-spec'));
  it('flags missing talents', () => expect(L.profileProblems(snap({ event: { talentTree: [] } }))).toContain('no-talents'));
  it('flags too few gear slots', () => {
    const gear = fullGear().map((g, i) => (i < 5 ? { id: 0 } : g));
    expect(L.profileProblems(snap({ event: { gear } })).join()).toMatch(/incomplete-gear/);
  });
});

describe('dedupeFights', () => {
  const f = (reportCode, fightId, startAbs, over = {}) => ({ reportCode, fightId, encounterId: 1, difficulty: 4, startAbs, ...over });
  it('collapses the same pull logged in two reports and discloses the dropped copy', () => {
    const { fights, duplicates } = L.dedupeFights([f('B', 2, 100_800), f('A', 1, 100_000)]);
    expect(fights).toHaveLength(1);
    expect(duplicates).toEqual([{ dropped: 'B#2', keptAs: 'A#1' }]);
  });
  it('keeps back-to-back pulls of the same boss', () => expect(L.dedupeFights([f('A', 1, 0), f('A', 2, 400_000)]).fights).toHaveLength(2));
  it('does not merge different difficulty or encounter', () => {
    expect(L.dedupeFights([f('A', 1, 0), f('B', 1, 0, { difficulty: 3 }), f('C', 1, 0, { encounterId: 2 })]).fights).toHaveLength(3);
  });
});

describe('selectCurrentProfiles (freshness)', () => {
  const now = 1_000_000 + 40 * 86400000;
  const at = (days, over) => snap({ report: { code: `R${days}`, startTime: now - days * 86400000 }, event: { timestamp: 0, ...over?.event }, fight: { startTime: 0 } });
  it('uses the newest complete snapshot, not an older one', () => {
    const cur = L.selectCurrentProfiles([at(10, { event: { gear: fullGear().map((g, i) => (i === 0 ? { ...g, id: 111 } : g)) } }), at(2)], { nowMs: now });
    const p = Object.values(cur)[0];
    expect(p.profile.source.reportCode).toBe('R2');
    expect(p.status).toBe('ok');
  });
  it('falls back to an older complete snapshot and flags the newer incomplete one', () => {
    const cur = L.selectCurrentProfiles([at(9), at(1, { event: { talentTree: [] } })], { nowMs: now });
    const p = Object.values(cur)[0];
    expect(p.profile.source.reportCode).toBe('R9');
    expect(p.newerIncomplete.problems).toContain('no-talents');
  });
  it('marks old profiles stale and fully incomplete characters unknown', () => {
    expect(Object.values(L.selectCurrentProfiles([at(30)], { nowMs: now }))[0].status).toBe('stale');
    const u = Object.values(L.selectCurrentProfiles([at(1, { event: { talentTree: [] } })], { nowMs: now }))[0];
    expect(u.status).toBe('unknown');
    expect(u.profile).toBeNull();
  });
  it('never mixes specs: a spec change is judged on its own latest snapshot', () => {
    const cur = L.selectCurrentProfiles([at(9, { event: { specID: 71 } }), at(1, { event: { specID: 72 } })], { nowMs: now });
    expect(Object.values(cur)[0].profile.spec).toBe('Fury');
  });
});

describe('selectPrimaryProfiles (primary spec from logs)', () => {
  const now = 1_000_000 + 40 * 86400000;
  const at = (days, specID) => snap({ report: { code: `R${days}-${specID}`, startTime: now - days * 86400000 }, event: { timestamp: 0, specID }, fight: { startTime: 0 } });
  it('picks the most-played spec and uses its latest snapshot, not the newest snapshot overall', () => {
    // Arms (71) x3, one recent night of Protection (73)
    const cur = Object.values(L.selectPrimaryProfiles([at(9, 71), at(7, 71), at(5, 71), at(1, 73)], { nowMs: now }))[0];
    expect(cur.primarySpec).toBe('Arms');
    expect(cur.profile.spec).toBe('Arms');
    expect(cur.profile.source.reportCode).toBe('R5-71');
    expect(cur.specShare).toEqual({ Arms: 0.75, Protection: 0.25 });
  });
  it('breaks a tie toward the spec seen most recently', () => {
    const cur = Object.values(L.selectPrimaryProfiles([at(9, 71), at(1, 72)], { nowMs: now }))[0];
    expect(cur.primarySpec).toBe('Fury');
  });
  it('lets an officer pin the primary spec, using that spec snapshot even when another is played more', () => {
    const snaps = [at(9, 71), at(7, 72), at(5, 72), at(1, 72)];
    const key = snaps[0].character.key;
    const cur = Object.values(L.selectPrimaryProfiles(snaps, { nowMs: now, specOverrides: { [key]: 'Arms' } }))[0];
    expect(cur.primarySpec).toBe('Arms');
    expect(cur.profile.spec).toBe('Arms');
    expect(cur.specOverride).toEqual({ applied: true, spec: 'Arms' });
    expect(cur.specShare).toEqual({ Fury: 0.75, Arms: 0.25 });
  });
  it('ignores an override for a spec the raider was never seen in, and says so', () => {
    const snaps = [at(9, 71), at(7, 71)];
    const key = snaps[0].character.key;
    const cur = Object.values(L.selectPrimaryProfiles(snaps, { nowMs: now, specOverrides: { [key]: 'Fury' } }))[0];
    expect(cur.primarySpec).toBe('Arms');
    expect(cur.specOverride).toMatchObject({ applied: false });
  });
  it('never mixes specs: a spec with no valid snapshot is unknown, not borrowed from another spec', () => {
    const bad = (days) => snap({ report: { code: `B${days}`, startTime: now - days * 86400000 }, event: { timestamp: 0, specID: 71, talentTree: [] }, fight: { startTime: 0 } });
    const cur = Object.values(L.selectPrimaryProfiles([bad(5), bad(4), at(1, 72)], { nowMs: now }))[0];
    expect(cur.primarySpec).toBe('Arms');
    expect(cur.status).toBe('unknown');
    expect(cur.profile).toBeNull();
  });
});

describe('proposeRoster', () => {
  const pull = (startAbs, keys) => ({ startAbs, participantKeys: keys, names: Object.fromEntries(keys.map((k) => [k, k])) });
  it('proposes core / occasional / former and lets overrides win', () => {
    const pulls = [pull(0, ['old']), pull(10, ['a', 'b']), pull(11, ['a']), pull(12, ['a']), pull(13, ['a'])];
    const r = Object.fromEntries(L.proposeRoster({ pulls, windowStartMs: 10, overrides: { b: 'guest' } }).map((x) => [x.key, x]));
    expect(r.a.proposed).toBe('core');
    expect(r.b).toMatchObject({ proposed: 'occasional', final: 'guest', overridden: true });
    expect(r.old.proposed).toBe('former');
  });
});

describe('eligibility', () => {
  it('enforces armor weight', () => {
    expect(L.eligibility({ className: 'Mage', item: { slot: 'Chest', armorWeight: 'Plate' } })).toBe('ineligible');
    expect(L.eligibility({ className: 'Warrior', item: { slot: 'Chest', armorWeight: 'Plate' } })).toBe('eligible');
  });
  it('leaves rings/trinkets open and weapons to the evaluator', () => {
    expect(L.eligibility({ className: 'Mage', item: { slot: 'finger1', armorWeight: null } })).toBe('eligible');
    expect(L.eligibility({ className: 'Mage', item: { slot: 'main_hand', armorWeight: null } })).toBe('unverified');
  });
});

describe('summarizeItemResults (aggregation rules)', () => {
  it('counts failed evaluations as unknown and never sums or averages across raiders', () => {
    const s = L.summarizeItemResults([{ raider: 'A', gain: 1.5 }, { raider: 'B', gain: null, status: 'failed' }, { raider: 'C', gain: 0 }, { raider: 'D', gain: 3.1 }]);
    expect(s).toMatchObject({ modeledCount: 3, unknownCount: 1, unknownReasons: ['failed'], bestModeled: { raider: 'D', gain: 3.1 } });
    expect(s).not.toHaveProperty('total');
    expect(s).not.toHaveProperty('mean');
  });
  it('reports no best when everything is unknown', () => {
    expect(L.summarizeItemResults([{ raider: 'A', gain: null, status: 'unsupported' }]).bestModeled).toBeNull();
  });
});

describe('summarizeCoverage', () => {
  it('lists failed reports and counts removed duplicates', () => {
    const c = L.summarizeCoverage({ listed: [{ code: 'a', startTime: 1 }, { code: 'b', startTime: 2 }], ingested: [{ code: 'a' }], failed: [{ code: 'b', error: 'x' }], duplicates: [{ dropped: 'a#1', keptAs: 'b#1' }] });
    expect(c).toMatchObject({ reportsListed: 2, reportsIngested: 1, duplicatePullsRemoved: 1, reportsNotAttempted: [] });
    expect(c.reportsFailed).toHaveLength(1);
  });
});
