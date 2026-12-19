import { describe, expect, it } from 'vitest';
import type { MythicPlusRun, Role } from '../../scoring/types';
import { buildComps, findGuildGroups, isTimingGroup, keyRoles, pairRecords, roleRisk, filterGuildGroups, DEFAULT_GROUP_FILTERS, eventAvailability, addScoredRoles, scoreFor, improveTogether, teamScore, type CompMember } from './mplusComp';

function run(id: number, level: number, upgrades: number, day = 1): MythicPlusRun {
  return {
    id: `key-${id}`,
    dungeon: 'Murder Row',
    level,
    upgrades,
    completedAt: `2026-09-${String(day).padStart(2, '0')}T20:00:00.000Z`,
    score: level * 30,
    iconUrl: '',
    url: `https://raider.io/mythic-plus-runs/season-mn-2/${id}-${level}-murder-row`,
  };
}

/** `role` is their main key role; `alsoKeysAs` are roles they've played in fewer keys. */
function member(name: string, role: Role, rio: number, runs: MythicPlusRun[] = [], alsoKeysAs: Role[] = [], cls = 'Rogue', person?: string): CompMember {
  const roles = [role, ...alsoKeysAs].map((r, i) => ({ role: r, spec: `${r}-spec`, keys: 10 - i }));
  return { name, class: cls, roles, rio, runs, person };
}

describe('findGuildGroups', () => {
  it('groups raiders by the keys they shared and counts timed vs depleted', () => {
    const a = member('Alpha', 'tank', 3000, [run(1, 12, 1, 3), run(2, 13, 0, 2), run(9, 10, 1)]);
    const b = member('Bravo', 'dps', 2800, [run(1, 12, 1, 3), run(2, 13, 0, 2)]);
    const c = member('Charlie', 'healer', 2700, [run(3, 10, 2)]);

    const groups = findGuildGroups([a, b, c]);
    expect(groups).toHaveLength(1);
    expect(groups[0].members).toEqual(['Alpha', 'Bravo']);
    expect(groups[0].runs.map((r) => r.level)).toEqual([12, 13]);
    expect(groups[0].timed).toBe(1);
    expect(groups[0].bestTimed).toBe(12);
    expect(isTimingGroup(groups[0])).toBe(true);
  });

  it('records who played what in each shared key, tank and healer first', () => {
    const shared = run(1, 12, 1);
    const groups = findGuildGroups([
      member('Zed', 'dps', 1, [{ ...shared, role: 'dps', spec: 'Havoc' }]),
      member('Ann', 'dps', 1, [{ ...shared, role: 'tank', spec: 'Protection' }]),
    ]);
    expect(groups[0].runs[0].lineup).toEqual([
      { name: 'Ann', role: 'tank', spec: 'Protection' },
      { name: 'Zed', role: 'dps', spec: 'Havoc' },
    ]);
  });

  it('keeps a trio separate from the pair inside it', () => {
    const shared = run(1, 11, 0);
    const groups = findGuildGroups([
      member('A', 'dps', 1, [shared, run(2, 10, 1)]),
      member('B', 'dps', 1, [shared, run(2, 10, 1)]),
      member('C', 'dps', 1, [shared]),
    ]);
    expect(groups.map((g) => g.members.join(','))).toEqual(expect.arrayContaining(['A,B,C', 'A,B']));
    expect(groups.find((g) => g.members.length === 3)!.timed).toBe(0);
    // The pair's record includes the key they ran with C in it.
    expect(pairRecords(groups).get('A|B')).toEqual({ runs: 2, timed: 1 });
  });

  it('skips runs with no id (sample data), which cannot be matched', () => {
    const noId = { ...run(1, 10, 1), id: undefined };
    expect(findGuildGroups([member('A', 'dps', 1, [noId]), member('B', 'dps', 1, [noId])])).toEqual([]);
  });

  it('matches a backfilled key (no URL) with the linked copy a guildie has, and keeps the link', () => {
    const linked = run(1, 12, 1);
    const backfilled = { ...linked, url: '', role: null, spec: null };
    const groups = findGuildGroups([member('A', 'dps', 1, [backfilled]), member('B', 'tank', 1, [{ ...linked, role: 'tank' as const, spec: 'Blood' }])]);
    expect(groups).toHaveLength(1);
    expect(groups[0].runs[0].url).toBe(linked.url);
    expect(groups[0].runs[0].lineup).toEqual([
      { name: 'B', role: 'tank', spec: 'Blood' },
      { name: 'A', role: null, spec: null },
    ]);
  });
});

describe('buildComps', () => {
  it('builds one tank, one healer and three DPS per group, and benches the rest', () => {
    const roster = [
      member('T1', 'tank', 3000),
      member('T2', 'tank', 2000),
      member('H1', 'healer', 2900),
      member('D1', 'dps', 2800),
      member('D2', 'dps', 2700),
      member('D3', 'dps', 2600),
      member('D4', 'dps', 2500),
    ];
    const { comps, bench } = buildComps(roster, []);
    expect(comps).toHaveLength(1);
    expect(comps[0].tank!.member.name).toBe('T1');
    expect(comps[0].dps.map((d) => d.member.name)).toEqual(['D1', 'D2', 'D3']);
    expect(bench.map((m) => m.name)).toEqual(['D4', 'T2']);
  });

  it('prefers a slightly lower score that has timed keys with the group over one that keeps depleting', () => {
    const timedTogether = [1, 2, 3, 4].map((i) => run(i, 12, 1));
    const depletedTogether = [5, 6, 7, 8].map((i) => run(i, 12, 0));
    const roster = [
      member('Tank', 'tank', 3000, [...timedTogether, ...depletedTogether]),
      member('Healer', 'healer', 3000),
      member('Keeper', 'dps', 2500, timedTogether),
      member('Depleter', 'dps', 2600, depletedTogether),
      member('D1', 'dps', 2900),
      member('D2', 'dps', 2900),
    ];
    const { comps, bench } = buildComps(roster, findGuildGroups(roster));
    expect(comps[0].dps.map((d) => d.member.name)).toContain('Keeper');
    expect(bench.map((m) => m.name)).toEqual(['Depleter']);
    expect(comps[0].history[0]).toMatchObject({ a: 'Tank', b: 'Keeper', runs: 4, timed: 4 });
  });

  it('aims each group at the median of its members\' best timed key', () => {
    const roster = [
      member('T', 'tank', 1, [run(1, 14, 1)]),
      member('H', 'healer', 1, [run(2, 10, 1)]),
      member('D1', 'dps', 1, [run(3, 12, 1)]),
      member('D2', 'dps', 1, [run(4, 20, 0)]),
      member('D3', 'dps', 1),
    ];
    expect(buildComps(roster, []).comps[0].targetLevel).toBe(12);
  });
});

describe('keyRoles', () => {
  const keyed = (role: Role, spec: string) => ({ ...run(1, 10, 1), role, spec });

  it('lists every role played in recent keys, most-played first, not the raid role', () => {
    const runs = [keyed('dps', 'Elemental'), keyed('healer', 'Restoration'), keyed('healer', 'Restoration')];
    expect(keyRoles(runs, { role: 'dps', spec: 'Elemental' })).toEqual([
      { role: 'healer', spec: 'Restoration', keys: 2 },
      { role: 'dps', spec: 'Elemental', keys: 1 },
    ]);
  });

  it('breaks a tie with the most recent key', () => {
    const runs = [keyed('dps', 'Havoc'), keyed('tank', 'Vengeance')];
    expect(keyRoles(runs, { role: 'tank', spec: 'Vengeance' }).map((r) => r.role)).toEqual(['dps', 'tank']);
  });

  it('falls back to the raid role when no run records one', () => {
    expect(keyRoles([run(1, 10, 1)], { role: 'tank', spec: 'Blood' })).toEqual([{ role: 'tank', spec: 'Blood', keys: 0 }]);
  });
});

describe('buildComps with raiders who key more than one role', () => {
  it('puts a DPS who has tanked keys in the tank slot when no main tank is left', () => {
    const roster = [
      member('Tank', 'tank', 3000),
      member('H1', 'healer', 3000),
      member('H2', 'healer', 2900),
      member('Flex', 'dps', 2800, [], ['tank']),
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((n) => member(n, 'dps', 2500)),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps).toHaveLength(2);
    expect(comps[0].tank!.member.name).toBe('Tank');
    expect(comps[1].tank).toMatchObject({ member: { name: 'Flex' }, spec: 'tank-spec', offRole: true });
  });

  it('prefers a main-role raider of similar score over an off-role one', () => {
    const roster = [
      member('Tank', 'tank', 3000),
      member('Healer', 'healer', 2700),
      member('FlexHealer', 'dps', 2750, [], ['healer']),
      member('A', 'dps', 2500),
      member('B', 'dps', 2500),
      member('C', 'dps', 2500),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps[0].healer!.member.name).toBe('Healer');
    expect(comps[0].dps.map((d) => d.member.name)).toContain('FlexHealer');
  });

  it("doesn't spend the only possible healer on a DPS slot", () => {
    const roster = [
      member('Tank', 'tank', 1000),
      member('StarDps', 'dps', 3000, [], ['healer']),
      member('A', 'dps', 2000),
      member('B', 'dps', 2000),
      member('C', 'dps', 2000),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps).toHaveLength(1);
    expect(comps[0].healer!.member.name).toBe('StarDps');
  });
});

describe('roleRisk', () => {
  const dps = (n: string) => member(n, 'dps', 1);

  it('names the role that caps the group count and how many more it would take', () => {
    const roster = [member('T', 'tank', 1), member('H1', 'healer', 1), member('H2', 'healer', 1), ...['a', 'b', 'c', 'd', 'e', 'f'].map(dps)];
    const risk = roleRisk(roster);
    expect(risk.groups).toBe(1);
    expect(risk.short).toEqual([{ role: 'tank', need: 1 }]);
    expect(risk.critical.map((m) => m.name)).toEqual(['T']);
  });

  it('shows how many groups depend on people playing an off-role', () => {
    const roster = [
      member('T', 'tank', 1),
      member('Flex', 'dps', 1, [], ['tank']),
      member('H1', 'healer', 1),
      member('H2', 'healer', 1),
      ...['a', 'b', 'c', 'd', 'e', 'f'].map(dps),
    ];
    const risk = roleRisk(roster);
    expect(risk.groups).toBe(2);
    expect(risk.mainRoleGroups).toBe(1);
    expect(risk.coverage.find((c) => c.role === 'tank')!.flex.map((m) => m.name)).toEqual(['Flex']);
    expect(risk.critical.map((m) => m.name)).toEqual(expect.arrayContaining(['T', 'Flex', 'H1', 'H2']));
  });

  it('needs several DPS for another group when DPS is what is short', () => {
    const roster = [member('T1', 'tank', 1), member('T2', 'tank', 1), member('H1', 'healer', 1), member('H2', 'healer', 1), ...['a', 'b', 'c', 'd'].map(dps)];
    expect(roleRisk(roster).short).toEqual([{ role: 'dps', need: 2 }]);
  });
});

describe('filterGuildGroups', () => {
  const shared = [run(1, 12, 1, 20), run(2, 8, 0, 5), { ...run(3, 12, 0, 21), dungeon: 'Kings’ Rest' }];
  const roster = [member('A', 'tank', 1, shared), member('B', 'dps', 1, shared), member('C', 'dps', 1, [shared[0]]), member('D', 'dps', 1, [shared[0]])];
  const all = { ...DEFAULT_GROUP_FILTERS, minKeys: 1 };

  it('counts only keys that match the period, level and dungeon', () => {
    const recent = filterGuildGroups(roster, { ...all, since: '2026-09-15T00:00:00.000Z' });
    expect(recent.map((g) => [g.members.join(','), g.runs.length])).toEqual(expect.arrayContaining([['A,B,C,D', 1], ['A,B', 1]]));
    expect(filterGuildGroups(roster, { ...all, minLevel: 10 }).find((g) => g.members.join() === 'A,B')!.runs).toHaveLength(1);
    expect(filterGuildGroups(roster, { ...all, dungeon: 'Murder Row' }).find((g) => g.members.join() === 'A,B')!.timed).toBe(0);
  });

  it('narrows by raider and by how many keys a group shares', () => {
    expect(filterGuildGroups(roster, { ...all, raider: 'C' }).map((g) => g.members.join())).toEqual(['A,B,C,D']);
    expect(filterGuildGroups(roster, { ...all, minKeys: 2 }).map((g) => g.members.join())).toEqual(['A,B']);
  });
});

describe('eventAvailability', () => {
  const invites = [
    { name: 'narima', answer: 'coming' as const },
    { name: 'Odarn', answer: 'maybe' as const },
    { name: 'Silkmeadow', answer: 'no' as const },
    { name: 'Altchar', answer: 'coming' as const },
  ];
  const list = ['Narima', 'Odarn', 'Silkmeadow', 'Zakainu'];

  it('marks everyone not coming as away, matching names without regard to case', () => {
    const a = eventAvailability(list, invites, false);
    expect([...a.away].sort()).toEqual(['Odarn', 'Silkmeadow', 'Zakainu']);
    expect(a.coming).toEqual(['Narima']);
    expect(a.maybe).toEqual(['Odarn']);
    expect(a.extra).toEqual(['Altchar']);
  });

  it('counts tentative when asked to', () => {
    expect([...eventAvailability(list, invites, true).away].sort()).toEqual(['Silkmeadow', 'Zakainu']);
  });
});

describe('group utility', () => {
  const dps = (n: string, cls: string, rio = 2500) => member(n, 'dps', rio, [], [], cls);

  it('takes a lust class over a slightly higher score when the group has no lust', () => {
    const roster = [member('T', 'tank', 3000, [], [], 'Warrior'), member('H', 'healer', 3000, [], [], 'Priest'), dps('A', 'Rogue', 2800), dps('B', 'Rogue', 2800), dps('C', 'Rogue', 2700), dps('Sham', 'Shaman', 2600)];
    const { comps } = buildComps(roster, []);
    expect(comps[0].dps.map((d) => d.member.name)).toContain('Sham');
    expect(comps[0].utility.utilities.find((u) => u.id === 'lust')!.by).toEqual([{ name: 'Sham', ability: 'Bloodlust' }]);
  });

  it('spreads lust across groups instead of stacking it in one', () => {
    const roster = [
      member('T1', 'tank', 3000, [], [], 'Warrior'), member('T2', 'tank', 2900, [], [], 'Warrior'),
      member('H1', 'healer', 3000, [], [], 'Priest'), member('H2', 'healer', 2900, [], [], 'Priest'),
      dps('Mage1', 'Mage', 3000), dps('Mage2', 'Mage', 2990), dps('R1', 'Rogue'), dps('R2', 'Rogue'), dps('R3', 'Rogue'), dps('R4', 'Rogue'),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps.map((c) => c.utility.utilities.find((u) => u.id === 'lust')!.by.length)).toEqual([1, 1]);
  });

  it('shows what a group is missing', () => {
    const roster = [member('T', 'tank', 1, [], [], 'Warrior'), member('H', 'healer', 1, [], [], 'Priest'), dps('A', 'Rogue'), dps('B', 'Rogue'), dps('C', 'Rogue')];
    const u = buildComps(roster, []).comps[0].utility;
    expect(u.utilities.find((x) => x.id === 'bres')!.by).toEqual([]);
    expect(u.buffs.sort()).toEqual(['Battle Shout', 'Fortitude']);
  });
});

describe('alts', () => {
  it('never puts the same person in two groups, and counts them once for role coverage', () => {
    const roster = [
      member('Main', 'tank', 3000, [], [], 'Warrior', 'Main'),
      member('Alt', 'tank', 2900, [], [], 'Paladin', 'Main'),
      member('H1', 'healer', 1), member('H2', 'healer', 1),
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((n) => member(n, 'dps', 1)),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps).toHaveLength(1);
    expect(roleRisk(roster).groups).toBe(1);
    expect(roleRisk(roster).short).toEqual([{ role: 'tank', need: 1 }]);
  });
});

describe('officers per group (at most)', () => {
  const off = (m: CompMember) => ({ ...m, officer: true });
  // Two groups' worth; the three officers are the top DPS, so without a cap they'd bunch up.
  const roster = () => [
    member('T1', 'tank', 3000), member('T2', 'tank', 2900),
    member('H1', 'healer', 3000), member('H2', 'healer', 2900),
    off(member('OffA', 'dps', 2990)), off(member('OffB', 'dps', 2980)), off(member('OffC', 'dps', 2970)),
    ...['a', 'b', 'c'].map((n) => member(n, 'dps', 2500)),
  ];

  it('no limit: officers go wherever they fit best', () => {
    const { comps } = buildComps(roster(), []);
    expect(comps.map((c) => c.officers)).toEqual([3, 0]);
  });

  it('at most 2: spreads them out', () => {
    const { comps, bench } = buildComps(roster(), [], { maxOfficers: 2 });
    expect(comps.map((c) => c.officers).sort()).toEqual([1, 2]);
    expect(bench).toHaveLength(0);
    expect(comps.some((c) => c.officersOver)).toBe(false);
  });

  it("at most 1: an officer who doesn't fit sits out", () => {
    const { comps, bench } = buildComps([...roster(), member('d', 'dps', 2400)], [], { maxOfficers: 1 });
    expect(comps.map((c) => c.officers)).toEqual([1, 1]);
    expect(bench.map((m) => m.name)).toEqual(['OffC']);
  });

  it("never puts an extra officer in a DPS slot -- fewer groups instead", () => {
    // Only 3 non-officer DPS for two groups at most 1 officer each: one group can't be made.
    const { comps } = buildComps(roster(), [], { maxOfficers: 1 });
    expect(comps.every((c) => c.officers <= 1)).toBe(true);
  });

  it('none: officers sit out', () => {
    const { comps, bench } = buildComps(roster(), [], { maxOfficers: 0 });
    expect(comps.every((c) => c.officers === 0)).toBe(true);
    expect(bench.filter((m) => m.officer)).toHaveLength(3);
  });

  it('goes over the cap only for a tank or healer nobody else can be, and flags it', () => {
    // The only tank and the only healer are both officers.
    const r = [off(member('OT', 'tank', 3000)), off(member('OH', 'healer', 2900)), ...['a', 'b', 'c'].map((n) => member(n, 'dps', 1))];
    const { comps } = buildComps(r, [], { maxOfficers: 1 });
    expect(comps).toHaveLength(1);
    expect(comps[0]).toMatchObject({ officers: 2, officersOver: true });
  });
});

describe('scores in other roles', () => {
  it('adds a role they have a real score in, with their best spec there', () => {
    // Silkmeadow: DPS 2916, tank 1571 (54%) -- can tank.
    const roles = addScoredRoles([{ role: 'dps', spec: 'Retribution', keys: 12 }], { tank: 1571, healer: 0, dps: 2916 }, [{ spec: 'Retribution', score: 2916 }, { spec: 'Protection', score: 1571 }]);
    expect(roles).toEqual([{ role: 'dps', spec: 'Retribution', keys: 12 }, { role: 'tank', spec: 'Protection', keys: 0 }]);
  });

  it("doesn't count a role they barely tried", () => {
    // Elifarrow: DPS 2663, tank 156.
    expect(addScoredRoles([{ role: 'dps', spec: 'Havoc', keys: 10 }], { tank: 156, healer: 0, dps: 2663 }).map((r) => r.role)).toEqual(['dps']);
  });

  it('leads with their best-scored role when no key says what they play', () => {
    const roles = addScoredRoles([{ role: 'dps', spec: 'Elemental', keys: 0 }], { tank: 0, healer: 2698, dps: 2308 }, [{ spec: 'Restoration', score: 2698 }, { spec: 'Elemental', score: 2002 }]);
    expect(roles.map((r) => r.role)).toEqual(['healer', 'dps']);
  });

  it('scores someone by their IO in the role they would play', () => {
    const m = { ...member('Silkmeadow', 'dps', 2916), roleScores: { tank: 1571, healer: 0, dps: 2916 } };
    expect(scoreFor(m, 'tank')).toBe(1571);
    expect(scoreFor(m, 'healer')).toBe(2916); // no score there: overall
  });

  it('prefers a real tank over a DPS whose tank IO is much lower', () => {
    const roster = [
      { ...member('RealTank', 'tank', 2400), roleScores: { tank: 2400, healer: 0, dps: 0 } },
      { ...member('FlexTank', 'dps', 2900, [], ['tank']), roleScores: { tank: 1500, healer: 0, dps: 2900 } },
      member('H', 'healer', 2500),
      ...['a', 'b'].map((n) => member(n, 'dps', 2000)),
    ];
    const { comps } = buildComps(roster, []);
    expect(comps[0].tank!.member.name).toBe('RealTank');
    expect(comps[0].dps.map((d) => d.member.name)).toContain('FlexTank');
  });
});

describe('everyone plays', () => {
  // 15 in the group, only 2 tanks and 2 healers -- still 3 groups of 5.
  const group15 = () => [
    member('T1', 'tank', 3000), member('T2', 'tank', 2900),
    member('H1', 'healer', 3000), member('H2', 'healer', 2900),
    { ...member('Flex', 'dps', 2800), roleScores: { tank: 0, healer: 2000, dps: 2800 } },
    ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((n, k) => member(n, 'dps', 2500 - k)),
  ].map((m) => ({ ...m, roles: m.roleScores ? [{ role: 'dps' as const, spec: 'x', keys: 5 }, { role: 'healer' as const, spec: 'y', keys: 0 }] : m.roles }));

  it('without it, only as many complete groups as the roles allow', () => {
    const { comps, bench } = buildComps(group15(), []);
    expect(comps).toHaveLength(2); // two tanks, so two complete groups
    expect(bench).toHaveLength(5);
    const all = buildComps(group15(), [], { leftovers: 'standIn' }).comps;
    expect(all).toHaveLength(3);
    expect(all[2].missingRoles).toEqual(['tank']); // Flex heals the third; nobody can tank it
  });

  it('puts everyone in a group of 5, and says which slot has nobody for its role', () => {
    const r = group15().filter((m) => m.name !== 'Flex').concat([member('k', 'dps', 1)]);
    expect(buildComps(r, []).comps).toHaveLength(2);
    const { comps, bench } = buildComps(r, [], { leftovers: 'standIn' });
    expect(comps).toHaveLength(3);
    expect(bench).toHaveLength(0);
    expect(comps.slice(0, 2).every((c) => c.missingRoles.length === 0)).toBe(true);
    expect(comps[2].missingRoles).toEqual(['tank', 'healer']);
  });

  it('leaves a remainder under 5 unplaced', () => {
    const r = group15().slice(0, 12);
    const { comps, bench } = buildComps(r, [], { leftovers: 'standIn' });
    expect(comps).toHaveLength(2);
    expect(bench).toHaveLength(2);
  });
});

describe('PUG the open spots', () => {
  it('13 people: two full groups and a group of 3 with 2 PUG spots', () => {
    const r = [
      member('T1', 'tank', 3000), member('T2', 'tank', 2900), member('T3', 'tank', 2800),
      member('H1', 'healer', 3000), member('H2', 'healer', 2900),
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((n, k) => member(n, 'dps', 2500 - k)),
    ];
    const { comps, bench } = buildComps(r, [], { leftovers: 'pug' });
    expect(comps).toHaveLength(3);
    expect(bench).toHaveLength(0);
    expect(comps.slice(0, 2).every((c) => c.pugs.length === 0)).toBe(true);
    expect(comps[2].tank!.member.name).toBe('T3');
    expect(comps[2].healer).toBeNull();
    expect(comps[2].pugs).toEqual(['healer', 'dps']);
  });

  it('a missing tank is a PUG spot, not a DPS standing in', () => {
    const r = [member('H', 'healer', 1), ...['a', 'b', 'c'].map((n) => member(n, 'dps', 1))];
    const pug = buildComps(r, [], { leftovers: 'pug' }).comps[0];
    expect(pug.tank).toBeNull();
    expect(pug.pugs).toEqual(['tank']);
    expect(pug.missingRoles).toEqual([]);
    const standIn = buildComps([...r, member('d', 'dps', 1)], [], { leftovers: 'standIn' }).comps[0];
    expect(standIn.missingRoles).toEqual(['tank']);
  });

  it('with an officer cap, an officer who does not fit gets their own group instead of breaking it', () => {
    const off = (m: CompMember) => ({ ...m, officer: true });
    const r = [member('T', 'tank', 1), member('H', 'healer', 1), off(member('O1', 'dps', 3)), off(member('O2', 'dps', 2)), member('a', 'dps', 1)];
    const { comps, bench } = buildComps(r, [], { leftovers: 'pug', maxOfficers: 1 });
    expect(bench).toHaveLength(0);
    expect(comps.every((c) => c.officers <= 1)).toBe(true);
    expect(comps[0].pugs).toEqual(['dps']);
  });
});

describe('improving all groups together', () => {
  const ctx = (groups: ReturnType<typeof findGuildGroups> = []) => ({ pairs: pairRecords(groups), maxRio: 3000, maxOfficers: null, leftovers: 'out' as const });
  const total = (teams: Array<Array<CompMember | null>>, c = ctx()) => teams.reduce((s, t) => s + teamScore(t, c), 0);

  it('spreads two lusts that start in the same group', () => {
    const t = (n: string) => member(n, 'tank', 2500, [], [], 'Warrior');
    const h = (n: string) => member(n, 'healer', 2500, [], [], 'Priest');
    const d = (n: string, cls = 'Rogue') => member(n, 'dps', 2500, [], [], cls);
    const start = [
      [t('T1'), h('H1'), d('Mage1', 'Mage'), d('Mage2', 'Mage'), d('R1')],
      [t('T2'), h('H2'), d('R2'), d('R3'), d('R4')],
    ];
    const out = improveTogether(start, [], ctx());
    const lusts = out.teams.map((team) => team.filter((m) => m?.class === 'Mage').length);
    expect(lusts).toEqual([1, 1]);
    expect(out.total).toBeGreaterThan(total(start));
  });

  it('brings a pair that times keys together into the same group', () => {
    const together = [1, 2, 3, 4].map((i) => run(i, 12, 1));
    const roster = [
      member('T1', 'tank', 2500, together), member('T2', 'tank', 2500),
      member('H1', 'healer', 2500), member('H2', 'healer', 2500),
      member('Buddy', 'dps', 2500, together), ...['a', 'b', 'c', 'd', 'e'].map((n) => member(n, 'dps', 2500)),
    ];
    const byName = (n: string) => roster.find((m) => m.name === n)!;
    const start = [
      ['T1', 'H1', 'a', 'b', 'c'].map(byName),
      ['T2', 'H2', 'Buddy', 'd', 'e'].map(byName),
    ];
    const out = improveTogether(start, [], ctx(findGuildGroups(roster)));
    const withT1 = out.teams.find((team) => team.some((m) => m?.name === 'T1'))!;
    expect(withT1.map((m) => m!.name)).toContain('Buddy');
  });

  it('gives the same groups every time for the same people', () => {
    const roster = [
      member('T1', 'tank', 3000), member('T2', 'tank', 2900), member('H1', 'healer', 3000), member('H2', 'healer', 2900),
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((n, k) => member(n, 'dps', 2500 - k * 10, [], [], k % 2 ? 'Mage' : 'Rogue')),
    ];
    const names = () => buildComps(roster, []).comps.map((c) => [c.tank!.member.name, c.healer!.member.name, ...c.dps.map((d) => d.member.name)].join(','));
    expect(names()).toEqual(names());
  });

  it('never loses anyone: everyone ends up in a group or not placed', () => {
    const roster = [member('T1', 'tank', 1), member('H1', 'healer', 1), ...['a', 'b', 'c', 'd', 'e'].map((n) => member(n, 'dps', 1))];
    const { comps, bench } = buildComps(roster, []);
    const placed = comps.flatMap((c) => [c.tank, c.healer, ...c.dps]).filter(Boolean).length;
    expect(placed + bench.length).toBe(roster.length);
  });
});

describe('group style', () => {
  // Three groups' worth with a wide spread of scores.
  const roster = () => [
    member('T1', 'tank', 3200), member('T2', 'tank', 2600), member('T3', 'tank', 2000),
    member('H1', 'healer', 3200), member('H2', 'healer', 2600), member('H3', 'healer', 2000),
    ...[3300, 3200, 3100, 2700, 2600, 2500, 2100, 2000, 1900].map((rio, k) => member(`d${k}`, 'dps', rio)),
  ];
  const spread = (comps: ReturnType<typeof buildComps>['comps']) => Math.max(...comps.map((c) => c.avgRio)) - Math.min(...comps.map((c) => c.avgRio));

  it('even: groups much closer in strength than best overall or push', () => {
    const even = buildComps(roster(), [], { style: 'even' }).comps;
    const push = buildComps(roster(), [], { style: 'push' }).comps;
    expect(even).toHaveLength(3);
    expect(spread(even)).toBeLessThan(150);
    expect(spread(even)).toBeLessThan(spread(push));
  });

  it('push: the strongest players end up together in group 1', () => {
    const push = buildComps(roster(), [], { style: 'push' }).comps;
    const g1 = [push[0].tank!, push[0].healer!, ...push[0].dps].map((p) => p.member.name).sort();
    expect(g1).toEqual(['H1', 'T1', 'd0', 'd1', 'd2']);
    expect(push[0].avgRio).toBeGreaterThan(push[1].avgRio);
    expect(push[1].avgRio).toBeGreaterThan(push[2].avgRio);
  });

  it('every style still places the same people and keeps roles right', () => {
    for (const style of ['best', 'even', 'push'] as const) {
      const { comps, bench } = buildComps(roster(), [], { style });
      expect(comps).toHaveLength(3);
      expect(bench).toHaveLength(0);
      expect(comps.every((c) => c.tank!.member.name.startsWith('T') && c.healer!.member.name.startsWith('H'))).toBe(true);
    }
  });
});
