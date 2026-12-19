import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('./reportBuilder.cjs');

const res = (itemId, slot, gain, gainError = 100, extra = {}) => ({ itemId, slot, itemName: `i${itemId}`, status: 'ok', gain, gainPct: gain / 2000, gainError, ...extra });
const raider = (name, over = {}) => ({ name, class: 'Shaman', spec: 'Elemental', role: 'dps', profileAgeDays: 1, evaluation: { status: 'ok', results: [] }, ...over });
const item = (itemId, boss, slot = 'finger1', over = {}) => ({ itemId, name: `i${itemId}`, slot, armorWeight: null, journalEncounterId: boss, dropIlvl: 311, bonusIds: [12843], ...over });
const boss = (id, killed, over = {}) => ({ raid: 'The Venomous Abyss', boss: `B${id}`, encounterId: id, journalId: id, killedByGuild: killed, progression: { pulls: 3, kills: killed ? 1 : 0 }, ...over });

describe('isUpgrade', () => {
  it('requires a positive gain beyond 2x the combined error', () => {
    expect(R.isUpgrade(res(1, 'head', 300, 100))).toBe(true);
    expect(R.isUpgrade(res(1, 'head', 150, 100))).toBe(false);
    expect(R.isUpgrade(res(1, 'head', -500, 100))).toBe(false);
    expect(R.isUpgrade({ status: 'failed', gain: null })).toBe(false);
  });
});

describe('bestPerItem', () => {
  it('keeps the better of the two ring/trinket slots and ignores the control row', () => {
    const m = R.bestPerItem([res(5, 'finger1', 100), res(5, 'finger2', 400), { ...res(9, 'head', 9999), control: true }]);
    expect(m.get(5).slot).toBe('finger2');
    expect(m.has(9)).toBe(false);
  });
});

describe('buildBossReport', () => {
  it('treats failed, missing and non-DPS evaluations as unknown/not-evaluated, never zero', () => {
    const rs = [
      raider('Ok', { evaluation: { status: 'ok', results: [res(1, 'finger1', 800)] } }),
      raider('Failed', { evaluation: { status: 'failed', reason: 'boom' } }),
      raider('Heals', { role: 'healer', spec: 'Holy', evaluation: { status: 'not-evaluated', reason: 'no model' } }),
      raider('Tank', { role: 'tank', spec: 'Blood', evaluation: { status: 'not-evaluated' } }),
    ];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1)], raiders: rs });
    const rows = Object.fromEntries(b.items[0].raiders.map((r) => [r.raider, r]));
    expect(rows.Ok).toMatchObject({ status: 'ok', gain: 800, upgrade: true });
    expect(rows.Failed.gain).toBeNull();
    expect(rows.Failed.status).toMatch(/^unknown/);
    expect(rows.Heals).toMatchObject({ gain: null, status: 'not-evaluated', metric: 'healer' });
    expect(rows.Tank).toMatchObject({ gain: null, status: 'not-evaluated', metric: 'tank' });
    expect(b.items[0].dps).toMatchObject({ modeledCount: 1, unknownCount: 1 });
  });

  it('respects armor-weight eligibility', () => {
    const rs = [raider('Mage', { class: 'Mage', evaluation: { status: 'ok', results: [] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1, 'chest', { armorWeight: 'Plate' })], raiders: rs });
    expect(b.items[0].raiders).toHaveLength(0);
  });

  it('marks an item not simulated for an OK raider as unknown, not a zero upgrade', () => {
    const rs = [raider('A', { evaluation: { status: 'ok', results: [] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1)], raiders: rs });
    expect(b.items[0].raiders[0]).toMatchObject({ gain: null, status: 'unknown:not-simulated' });
  });

  it('does not sum gains: the item summary has a best raider but no total', () => {
    const rs = [raider('A', { evaluation: { status: 'ok', results: [res(1, 'finger1', 500)] } }), raider('B', { evaluation: { status: 'ok', results: [res(1, 'finger1', 900)] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1)], raiders: rs });
    expect(b.items[0].dps.bestModeled).toEqual({ raider: 'B', gain: 900 });
    expect(JSON.stringify(b)).not.toMatch(/"total"|"sum"|"score"/);
    expect(b.potential.raidersWithAnyMeaningfulDpsUpgrade).toEqual(['A', 'B']);
  });
});

describe('weapons and tier pieces', () => {
  it('reports unsupported weapons with the reason, never as zero', () => {
    const rs = [raider('A', { evaluation: { status: 'ok', results: [], unsupported: [{ itemId: 7, reason: 'unverified-weapon-type' }] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(7, 1, 'weapon', { kind: 'weapon' })], raiders: rs });
    expect(b.items[0].raiders[0]).toMatchObject({ gain: null, status: 'unsupported:unverified-weapon-type' });
    expect(b.items[0].kind).toBe('weapon');
  });
  it('shows a tier piece only to the token class group', () => {
    const rs = [raider('Sham', { class: 'Shaman' }), raider('Mage', { class: 'Mage' })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(9, 1, 'hands', { kind: 'tier', allowableClasses: [3, 7, 13], armorWeight: 'Mail' })], raiders: rs });
    expect(b.items[0].raiders.map((r) => r.raider)).toEqual(['Sham']);
  });
});

describe('items the sim data does not have, and unusable weapons', () => {
  it('shows an item SimC does not know as unsupported with the reason, never as zero or a failure', () => {
    const rs = [raider('A', { evaluation: { status: 'ok', results: [], unsupported: [{ itemId: 5, reason: 'item-not-in-simc-data' }] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, false)], lootItems: [item(5, 1)], raiders: rs });
    expect(b.items[0].raiders[0]).toMatchObject({ gain: null, status: 'unsupported:item-not-in-simc-data' });
    expect(b.potential.itemsWithMeaningfulDpsUpgrade).toBe(0);
  });
  it('does not list a weapon with the wrong primary stat for the spec at all', () => {
    const rs = [raider('A', { evaluation: { status: 'ok', results: [], unsupported: [{ itemId: 6, reason: 'primary-stat-mismatch' }] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(6, 1, 'weapon', { kind: 'weapon' })], raiders: rs });
    expect(b.items[0].raiders).toHaveLength(0);
  });
});

describe('healer results (QE Live, entered by hand)', () => {
  const healer = (over = {}) => raider('Heals', { class: 'Priest', spec: 'Holy', role: 'healer', evaluation: { status: 'ok', unit: 'percent', healerResults: [{ itemId: 1, value: 1.4 }, { item: 'Other Ring', value: -0.2 }, { itemId: 3, value: null }] }, ...over });
  it('matches by item id or name and keeps the value as a separate healing metric', () => {
    const rs = [healer(), raider('Dps', { evaluation: { status: 'ok', results: [res(1, 'finger1', 900)] } })];
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1), { ...item(2, 1), name: 'Other Ring' }, item(3, 1)], raiders: rs });
    const rowFor = (i, who) => b.items[i].raiders.find((r) => r.raider === who);
    expect(rowFor(0, 'Heals')).toMatchObject({ metric: 'healer', status: 'ok', gain: 1.4, unit: 'percent', upgrade: true });
    expect(rowFor(1, 'Heals')).toMatchObject({ gain: -0.2, upgrade: false });
    expect(rowFor(0, 'Dps')).toMatchObject({ metric: 'dps', gain: 900 });
    expect(b.items[0].healer.bestModeled).toEqual({ raider: 'Heals', gain: 1.4 });
    expect(b.items[0].dps.bestModeled).toEqual({ raider: 'Dps', gain: 900 });
  });
  it('treats an item the healer run does not list, or a non-number, as unknown rather than zero', () => {
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(3, 1), item(9, 1)], raiders: [healer()] });
    expect(b.items[0].raiders[0]).toMatchObject({ gain: null, status: 'unknown:not-in-healer-results' });
    expect(b.items[1].raiders[0]).toMatchObject({ gain: null, status: 'unknown:not-in-healer-results' });
  });
  it('a healer with no results stays not-evaluated', () => {
    const [b] = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1)], raiders: [healer({ evaluation: { status: 'not-evaluated' } })] });
    expect(b.items[0].raiders[0]).toMatchObject({ gain: null, status: 'not-evaluated' });
  });
  it('scenario summary lists the best healer value per healer, separate from DPS and never summed', () => {
    const rs = [healer({ evaluation: { status: 'ok', unit: 'percent', healerResults: [{ itemId: 1, value: 1.4 }, { itemId: 2, value: 2.1 }] } })];
    const reports = R.buildBossReport({ bosses: [boss(1, true)], lootItems: [item(1, 1), item(2, 1)], raiders: rs });
    const c = R.compareScenarios(reports, rs)['The Venomous Abyss'].freshClear;
    expect(c.healers).toMatchObject({ evaluated: 1, total: 1, withAnyUpgrade: 1 });
    expect(c.healers.bestSingleUpgradePerHealer.Heals).toMatchObject({ value: 2.1, unit: 'percent' });
    expect(c.dpsRaidersEvaluated).toBe(0);
  });
});

describe('compareScenarios', () => {
  const rs = [raider('A', { evaluation: { status: 'ok', results: [res(1, 'finger1', 500), res(2, 'finger1', 900)] } }), raider('Broken', { evaluation: { status: 'failed' } })];
  const reports = R.buildBossReport({ bosses: [boss(1, true), boss(2, false)], lootItems: [item(1, 1), item(2, 2)], raiders: rs });
  const cmp = R.compareScenarios(reports, rs)['The Venomous Abyss'];

  it('splits killed bosses (fresh clear) from undefeated ones (potential only)', () => {
    expect(cmp.freshClear.bosses).toEqual(['B1']);
    expect(cmp.holdLockout.bosses).toEqual(['B2']);
    expect(cmp.holdLockout.basis).toMatch(/POTENTIAL only/);
  });
  it('reports the single best upgrade per raider, not a sum, and lists unknown raiders', () => {
    expect(cmp.freshClear.bestSingleUpgradePerRaider.A.gain).toBe(500);
    expect(cmp.holdLockout.bestSingleUpgradePerRaider.A.gain).toBe(900);
    expect(cmp.freshClear.dpsRaidersUnknown).toEqual(['Broken']);
  });
  it('keeps raids separate', () => {
    const rs2 = [raider('A', { evaluation: { status: 'ok', results: [res(1, 'finger1', 500), res(3, 'finger1', 700)] } })];
    const reps = R.buildBossReport({ bosses: [boss(1, true), boss(3, true, { raid: 'The Tidebound Grotto' })], lootItems: [item(1, 1), item(3, 3)], raiders: rs2 });
    const c = R.compareScenarios(reps, rs2);
    expect(Object.keys(c).sort()).toEqual(['The Tidebound Grotto', 'The Venomous Abyss']);
    expect(c['The Tidebound Grotto'].freshClear.bestSingleUpgradePerRaider.A.gain).toBe(700);
  });
});
