import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = require('./weaponRules.cjs');

const meta = new Map([
  [1, { itemClass: 2, itemSubClass: 4, inventoryType: 13 }], // 1H mace
  [2, { itemClass: 2, itemSubClass: 10, inventoryType: 17 }], // staff
  [3, { itemClass: 4, itemSubClass: 6, inventoryType: 14 }], // shield
  [4, { itemClass: 2, itemSubClass: 0, inventoryType: 13 }], // 1H axe
]);
const snap = (cls, spec, mh, oh) => ({ class: cls, spec, gear: [{ slot: 'main_hand', itemId: mh }, ...(oh ? [{ slot: 'off_hand', itemId: oh }] : [])] });
const observed = W.observedWeaponUse([snap('Shaman', 'Elemental', 1, 3), snap('Shaman', 'Elemental', 2), snap('Shaman', 'Enhancement', 1, 1)], meta);
const cand = (inv, sub, stats = [5], cls = 2) => ({ inventoryType: inv, itemSubClass: sub, itemClass: cls, stats });
const ele = { class: 'Shaman', spec: 'Elemental' };

describe('primary stat', () => {
  it('resolves spec primaries', () => {
    expect(W.primaryStat('Shaman', 'Enhancement')).toBe('agi');
    expect(W.primaryStat('Shaman', 'Elemental')).toBe('int');
    expect(W.primaryStat('Paladin', 'Holy')).toBe('int');
    expect(W.primaryStat('Paladin', 'Retribution')).toBe('str');
  });
  it('accepts flexible primary stat ids', () => {
    expect(W.primaryMatches([73], 'int')).toBe(true);
    expect(W.primaryMatches([72], 'int')).toBe(false);
  });
});

describe('weaponPlacements', () => {
  it('puts an observed 1H type in the main hand when a 1H is worn', () => {
    const r = W.weaponPlacements(cand(13, 4), ele, { mhInv: 13, ohInv: 14 }, observed);
    expect(r.placements).toEqual([{ slot: 'main_hand', clearOffHand: false }]);
  });
  it('lets a 2H replace a 1H+off-hand set only if the spec was seen wearing 2H, clearing the off-hand', () => {
    const r = W.weaponPlacements(cand(17, 10), ele, { mhInv: 13, ohInv: 14 }, observed);
    expect(r.placements).toEqual([{ slot: 'main_hand', clearOffHand: true }]);
  });
  it('replaces an off-hand shield with a shield, not a 1H weapon the spec never wore there', () => {
    expect(W.weaponPlacements(cand(14, 6, [5], 4), ele, { mhInv: 13, ohInv: 14 }, observed).placements).toEqual([{ slot: 'off_hand', clearOffHand: false }]);
    expect(W.weaponPlacements(cand(22, 0), ele, { mhInv: 13, ohInv: 14 }, observed).unsupported).toContain('unverified-weapon-type');
  });
  it('rejects primary-stat mismatches', () => {
    expect(W.weaponPlacements(cand(13, 4, [4]), ele, { mhInv: 13, ohInv: 14 }, observed).unsupported).toContain('primary-stat-mismatch');
  });
  it('marks never-observed weapon types unverified instead of guessing', () => {
    const r = W.weaponPlacements(cand(13, 15), ele, { mhInv: 13, ohInv: 14 }, observed); // dagger
    expect(r.placements).toEqual([]);
    expect(r.unsupported).toContain('unverified-weapon-type');
  });
  it('does not turn a 2H user into a dual-wielder', () => {
    const staffUser = { class: 'Shaman', spec: 'Elemental' };
    const r = W.weaponPlacements(cand(13, 4), staffUser, { mhInv: 17, ohInv: null }, observed);
    expect(r.unsupported.length).toBeGreaterThan(0);
  });
  it('reports specs with no observations as unsupported', () => {
    expect(W.weaponPlacements(cand(13, 4), { class: 'Mage', spec: 'Fire' }, { mhInv: 13, ohInv: null }, observed).unsupported).toContain('no-observed-weapon-use-for-spec');
  });
});
