import type { MythicPlusRun, Role } from '../../scoring/types';
import { groupUtility, utilityGain, UTILITIES, type UtilityCoverage, type UtilityId } from './mplusUtility';

/** A role someone has played in recent keys, the spec they played it as, and how many keys. */
export interface KeyRole {
  role: Role;
  spec: string;
  keys: number;
}

export interface CompMember {
  name: string;
  class: string;
  /** Every role they've keyed as recently, most-played first -- see keyRoles. */
  roles: KeyRole[];
  rio: number;
  runs: MythicPlusRun[];
  /** The real person behind this character (their main's name, from the officers' alt list), when they have alts in the pool -- one person fills one slot, whichever character they bring. */
  person?: string;
  /** Officer rank (see guildRanks.ts) -- for "officers per group". */
  officer?: boolean;
  /** This season's Raider.IO score in each role / spec, when known -- someone can switch to a role they have a real score in. */
  roleScores?: Record<Role, number> | null;
  specScores?: Array<{ spec: string; score: number }>;
}

// A role counts as one they can play if their score in it is at least this share of their
// best role's -- Silverhorn's 1571 tank next to 2916 DPS counts, a 156 tank from one try doesn't.
const REAL_ROLE_SHARE = 0.5;
const TANK_SPECS = new Set(['Blood', 'Vengeance', 'Guardian', 'Brewmaster', 'Protection']);
const HEALER_SPECS = new Set(['Restoration', 'Holy', 'Discipline', 'Mistweaver', 'Preservation']);

export function roleOfSpec(spec: string): Role {
  return TANK_SPECS.has(spec) ? 'tank' : HEALER_SPECS.has(spec) ? 'healer' : 'dps';
}

/**
 * Adds the roles someone has a real Raider.IO score in but no saved key shows them playing
 * (backfilled keys don't say who played what), each with their best spec in it. Roles their
 * keys already show stay first, in the same order.
 */
export function addScoredRoles(roles: KeyRole[], roleScores: Record<Role, number> | null | undefined, specScores: Array<{ spec: string; score: number }> = []): KeyRole[] {
  if (!roleScores) return roles;
  const best = Math.max(roleScores.tank, roleScores.healer, roleScores.dps);
  if (best <= 0) return roles;
  const extra = (['tank', 'healer', 'dps'] as Role[])
    .filter((r) => roleScores[r] >= best * REAL_ROLE_SHARE && !roles.some((k) => k.role === r))
    .sort((a, b) => roleScores[b] - roleScores[a])
    .map((r) => ({ role: r, spec: specScores.find((s) => roleOfSpec(s.spec) === r)?.spec ?? '', keys: 0 }));
  // With no key telling us their role at all, their best-scored role leads.
  const onlyFallback = roles.length === 1 && roles[0].keys === 0;
  if (onlyFallback && extra.length) return [...extra, ...roles.filter((k) => !extra.some((e) => e.role === k.role))];
  return [...roles, ...extra];
}

/** Their IO in the role they'd play, falling back to their overall score. */
export function scoreFor(m: CompMember, role: Role): number {
  const s = m.roleScores?.[role];
  return s && s > 0 ? s : m.rio;
}

/** A member in a comp slot, and whether that slot isn't the role they key as most. */
export interface Placed {
  member: CompMember;
  spec: string;
  offRole: boolean;
  /** Put here only so everyone plays: no key or score says they can play this role. */
  noRole?: boolean;
}

/** One guild key, with who played what in it -- from each raider's own Raider.IO record of the key. */
export interface GroupRun extends MythicPlusRun {
  lineup: Array<{ name: string; role: Role | null; spec: string | null }>;
}

/** A set of 2+ raiders who were in the same key together, and how those keys went. */
export interface GuildGroup {
  /** Sorted, so the same people always make the same group. */
  members: string[];
  /** Newest first. */
  runs: GroupRun[];
  timed: number;
  /** Highest key level this group timed together, or null if they never did. */
  bestTimed: number | null;
  lastRunAt: string;
}

export interface PairRecord {
  runs: number;
  timed: number;
}

export interface Comp {
  tank: Placed;
  healer: Placed;
  dps: Placed[];
  avgRio: number;
  /** Median of the members' best timed key in their recent runs -- a level this group can realistically aim for. Null when nobody has timed anything recently. */
  targetLevel: number | null;
  /** Every pair in the comp that has keyed together, best record first. */
  history: Array<{ a: string; b: string } & PairRecord>;
  /** How many officers are in the group, and whether that's fewer than asked for (roles made it impossible). */
  officers: number;
  officersShort: boolean;
  /** Slots filled by someone who doesn't play that role -- only with "everyone plays". */
  missingRoles: Role[];
  /** Lust, battle res, soothe, dispels, purge -- who brings each, empty when missing -- and the group buffs it has. */
  utility: { utilities: UtilityCoverage[]; buffs: string[] };
}

/**
 * Every role a raider has played in their recent keys, most-played first (ties go to the
 * most recent key), each with the spec they last played it as. Keys can be any role --
 * a raid healer who also keys as DPS, a raid tank who keys as Havoc -- so this, not the
 * raid role, decides which slots they can fill. Falls back to the raid role/spec when
 * no run records a role.
 */
export function keyRoles(runs: MythicPlusRun[], fallback: { role: Role; spec: string }): KeyRole[] {
  const byRole = new Map<Role, KeyRole>();
  for (const r of runs) {
    if (!r.role) continue;
    const k = byRole.get(r.role) ?? { role: r.role, spec: r.spec ?? fallback.spec, keys: 0 };
    k.keys++;
    byRole.set(r.role, k);
  }
  if (!byRole.size) return [{ ...fallback, keys: 0 }];
  return [...byRole.values()].sort((a, b) => b.keys - a.keys); // stable: insertion order is newest-first
}

/** A group times keys when at least half its shared keys were timed. */
export function isTimingGroup(g: GuildGroup): boolean {
  return g.timed * 2 >= g.runs.length;
}

/**
 * Two raiders whose runs share an id (dungeon + completion time + level -- see
 * mplusRunArchive.cjs) were in that key together. Covers the season as far as the
 * archive does. Runs without an id (sample data) can't be matched and are skipped.
 */
export function findGuildGroups(members: CompMember[]): GuildGroup[] {
  const byId = new Map<string, { run: MythicPlusRun; who: GroupRun['lineup'] }>();
  for (const m of members) {
    for (const run of m.runs) {
      if (!run.id) continue;
      const entry = byId.get(run.id) ?? { run, who: [] };
      // Prefer a copy with a Raider.IO link for the group's own record of the key.
      if (!entry.run.url && run.url) entry.run = run;
      entry.who.push({ name: m.name, role: run.role ?? null, spec: run.spec ?? null });
      byId.set(run.id, entry);
    }
  }

  const groups = new Map<string, GuildGroup>();
  for (const { run, who } of byId.values()) {
    if (who.length < 2) continue;
    const names = who.map((w) => w.name).sort();
    const key = names.join('|');
    const g = groups.get(key) ?? { members: names, runs: [], timed: 0, bestTimed: null, lastRunAt: run.completedAt };
    const order: Record<Role, number> = { tank: 0, healer: 1, dps: 2 };
    const lineup = [...who].sort((a, b) => (a.role ? order[a.role] : 3) - (b.role ? order[b.role] : 3) || a.name.localeCompare(b.name));
    g.runs.push({ ...run, lineup });
    if (run.upgrades > 0) {
      g.timed++;
      g.bestTimed = Math.max(g.bestTimed ?? 0, run.level);
    }
    if (run.completedAt > g.lastRunAt) g.lastRunAt = run.completedAt;
    groups.set(key, g);
  }

  for (const g of groups.values()) g.runs.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return [...groups.values()].sort((a, b) => b.runs.length - a.runs.length || b.lastRunAt.localeCompare(a.lastRunAt));
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Every two raiders who shared a key, however many other guildies were with them. */
export function pairRecords(groups: GuildGroup[]): Map<string, PairRecord> {
  const pairs = new Map<string, PairRecord>();
  for (const g of groups) {
    for (let i = 0; i < g.members.length; i++) {
      for (let j = i + 1; j < g.members.length; j++) {
        const k = pairKey(g.members[i], g.members[j]);
        const p = pairs.get(k) ?? { runs: 0, timed: 0 };
        p.runs += g.runs.length;
        p.timed += g.timed;
        pairs.set(k, p);
      }
    }
  }
  return pairs;
}

// How much a pair's shared history counts next to Raider.IO score. A pair that timed
// every key together is worth roughly a third of the roster's top score; one that
// depleted everything costs the same. Few shared keys count for less (a 1/1 is luck).
const SYNERGY_WEIGHT = 0.6;

function synergy(pairs: Map<string, PairRecord>, a: string, b: string): number {
  const p = pairs.get(pairKey(a, b));
  if (!p) return 0;
  const rate = (p.timed + 1) / (p.runs + 2); // pulled toward 50% when there are few keys
  const confidence = Math.min(p.runs, 4) / 4;
  return (rate - 0.5) * confidence;
}

function bestTimedLevel(m: CompMember): number | null {
  const timed = m.runs.filter((r) => r.upgrades > 0).map((r) => r.level);
  return timed.length ? Math.max(...timed) : null;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

// Playing a role you don't usually key as costs about 15% of the top score -- enough that
// a main-role raider of similar score wins the slot, not so much that a group is left
// without a tank when someone who's tanked keys before is available.
const OFF_ROLE_PENALTY = 0.15;

const SLOTS: Role[] = ['tank', 'healer', 'dps', 'dps', 'dps'];
const ROLES: Role[] = ['tank', 'healer', 'dps'];

function roleOf(m: CompMember, role: Role): KeyRole | undefined {
  return m.roles.find((r) => r.role === role);
}

function personOf(m: CompMember): string {
  return m.person ?? m.name;
}

/** One entry per real person: an alt-holder can fill any role any of their characters has keyed. */
function people(pool: CompMember[]): CompMember[] {
  const byPerson = new Map<string, CompMember>();
  for (const m of pool) {
    const p = byPerson.get(personOf(m));
    if (!p) byPerson.set(personOf(m), m);
    else byPerson.set(personOf(m), { ...p, roles: [...p.roles, ...m.roles.filter((r) => !roleOf(p, r.role))] });
  }
  return [...byPerson.values()];
}

/**
 * Can these raiders fill these slots, one person per slot? With only three roles this is
 * exact and cheap: it's possible exactly when, for every combination of roles, enough
 * people can play at least one of them to cover those roles' slots combined (Hall).
 */
function canFill(pool: CompMember[], slots: Role[]): boolean {
  const who = people(pool);
  for (let mask = 1; mask < 1 << ROLES.length; mask++) {
    const roles = ROLES.filter((_, i) => mask & (1 << i));
    const needed = slots.filter((s) => roles.includes(s)).length;
    const able = who.filter((m) => roles.some((r) => roleOf(m, r))).length;
    if (able < needed) return false;
  }
  return true;
}

function groupSlots(count: number): Role[] {
  return Array.from({ length: count }, () => SLOTS).flat();
}

// While a group still needs an officer, one is worth about this much extra -- enough to take
// an officer a bit early rather than be forced into a poor fit for the last slot.
const OFFICER_NEEDED_BONUS = 0.15;
// Spending the last possible tank/healer for a later group on another role costs about half a top score.
const RESERVE_COST = 0.5;

function officerPeople(pool: CompMember[]): number {
  return people(pool.filter((m) => m.officer)).length;
}

/**
 * Greedy, strongest group first, filling tank, then healer, then three DPS. Each slot
 * goes to whoever fits it best: their score, how keys went when they ran with the people
 * already in, and a small cost for a role they don't key as most. It first works out how
 * many full groups the available raiders can make, and never makes a pick that would cost
 * one -- so a raider who can tank isn't spent on DPS in group 1 when group 3 needs a tank.
 * With `officersPerGroup`, there are only as many groups as officers allow, and each group
 * gets at least that many; a group roles make that impossible for is built anyway and flagged.
 */
export function buildComps(
  members: CompMember[],
  groups: GuildGroup[],
  { officersPerGroup = 0, everyonePlays = false }: { officersPerGroup?: number; everyonePlays?: boolean } = {},
): { comps: Comp[]; bench: CompMember[] } {
  const pairs = pairRecords(groups);
  const maxRio = Math.max(1, ...members.map((m) => m.rio));
  let pool = [...members].sort((a, b) => b.rio - a.rio);

  let groupsLeftAfterThis = 0;
  // Doubling up on something scarce (a second lust in this group) costs what a later group
  // would lose by going without -- the greedy fill otherwise stacks lust in group 1.
  const hoardCost = (m: CompMember, team: Placed[]) => {
    let cost = 0;
    for (const u of UTILITIES) {
      if (!u.classes[m.class] || !team.some((t) => u.classes[t.member.class])) continue;
      const others = people(pool.filter((x) => personOf(x) !== personOf(m) && u.classes[x.class])).length;
      if (others < groupsLeftAfterThis) cost += u.weight;
    }
    return cost;
  };
  const fit = (m: CompMember, role: Role, team: Placed[]) =>
    scoreFor(m, role) / maxRio -
    (m.roles[0].role === role ? 0 : OFF_ROLE_PENALTY) +
    SYNERGY_WEIGHT * team.reduce((sum, t) => sum + synergy(pairs, m.name, t.member.name), 0) +
    utilityGain(m.class, team.map((t) => t.member.class)) -
    hoardCost(m, team);

  const N = Math.max(0, Math.min(5, officersPerGroup));
  // Complete groups the roles (and officers) allow; "everyone plays" then adds groups of 5
  // until everyone is placed, filled as well as the leftovers allow and flagged where not.
  let properCount = 0;
  while (canFill(pool, groupSlots(properCount + 1)) && officerPeople(pool) >= N * (properCount + 1)) properCount++;
  const groupCount = everyonePlays ? Math.max(properCount, Math.floor(people(pool).length / SLOTS.length)) : properCount;

  const comps: Comp[] = [];
  for (let g = 0; g < groupCount; g++) {
    groupsLeftAfterThis = groupCount - g - 1;
    const team: Placed[] = [];
    SLOTS.forEach((role, i) => {
      // Only protect groups the roles can actually support; extra "everyone plays" groups take what's left.
      const rest = g < properCount ? [...SLOTS.slice(i + 1), ...groupSlots(properCount - g - 1)] : SLOTS.slice(i + 1);
      const need = N - team.filter((t) => t.member.officer).length;
      const slotsLeft = SLOTS.length - i;
      const officerOk = (c: CompMember) => {
        const stillNeed = Math.max(0, need - (c.officer ? 1 : 0));
        if (stillNeed > slotsLeft - 1) return false; // this slot has to be an officer
        return officerPeople(pool.filter((m) => personOf(m) !== personOf(c))) >= N * (groupCount - g - 1) + stillNeed;
      };
      // "Everyone plays": the look-ahead only protects complete groups, so also keep someone
      // who can tank or heal for a later group that would otherwise have nobody in that role.
      const reserveCost = (c: CompMember) => {
        if (!everyonePlays) return 0;
        let cost = 0;
        for (const r of ['tank', 'healer'] as Role[]) {
          if (r === role || !roleOf(c, r)) continue;
          const others = people(pool.filter((m) => personOf(m) !== personOf(c) && roleOf(m, r))).length;
          // Later groups, plus this group's own slot for that role if it's still to fill.
          const stillNeeded = groupCount - g - 1 + (SLOTS.slice(i + 1).includes(r) ? 1 : 0);
          if (others < stillNeeded) cost += RESERVE_COST;
        }
        return cost;
      };
      const score = (c: CompMember) => fit(c, role, team) + (need > 0 && c.officer ? OFFICER_NEEDED_BONUS : 0) - reserveCost(c);
      const keepsRest = (c: CompMember) => canFill(pool.filter((m) => personOf(m) !== personOf(c)), rest);
      // Best first: right role, later groups still possible, officers met -> ... -> anyone left.
      const tiers: Array<(c: CompMember) => boolean> = [
        (c) => !!roleOf(c, role) && keepsRest(c) && (N === 0 || officerOk(c)),
        (c) => !!roleOf(c, role) && keepsRest(c),
        (c) => !!roleOf(c, role),
        () => everyonePlays,
      ];
      let best: CompMember | null = null;
      for (const ok of tiers) {
        for (const c of pool) if (ok(c) && (!best || score(c) > score(best))) best = c;
        if (best) break;
      }
      if (!best) return; // nobody left at all (fewer than 5 for the last "everyone plays" group)
      // Placing a character takes the person: their alts leave the pool too.
      const chosen: CompMember = best;
      pool = pool.filter((m) => personOf(m) !== personOf(chosen));
      const played = roleOf(chosen, role);
      team.push({ member: chosen, spec: played?.spec ?? chosen.roles[0].spec, offRole: chosen.roles[0].role !== role, noRole: !played });
    });

    const history: Comp['history'] = [];
    for (let i = 0; i < team.length; i++) {
      for (let j = i + 1; j < team.length; j++) {
        const p = pairs.get(pairKey(team[i].member.name, team[j].member.name));
        if (p) history.push({ a: team[i].member.name, b: team[j].member.name, ...p });
      }
    }
    history.sort((x, y) => y.timed / y.runs - x.timed / x.runs || y.runs - x.runs);

    if (team.length < SLOTS.length) {
      pool.push(...team.map((t) => t.member));
      break;
    }
    const [tank, healer, ...dps] = team;
    const officers = team.filter((t) => t.member.officer).length;
    comps.push({
      missingRoles: team.flatMap((t, i) => (t.noRole ? [SLOTS[i]] : [])),
      officers,
      officersShort: officers < N,
      tank,
      healer,
      dps,
      // Scored by what each plays here -- an off-role tank counts at their tank IO.
      avgRio: Math.round(team.reduce((s, t, i) => s + scoreFor(t.member, SLOTS[i]), 0) / team.length),
      targetLevel: median(team.map((t) => bestTimedLevel(t.member)).filter((l): l is number => l !== null)),
      history,
      utility: groupUtility(team.map((t) => ({ name: t.member.name, class: t.member.class }))),
    });
  }

  return { comps, bench: pool };
}

/** How many full groups (tank, healer, three DPS) these raiders can make. */
export function maxGroups(pool: CompMember[]): number {
  let n = 0;
  while (canFill(pool, groupSlots(n + 1))) n++;
  return n;
}

export interface RoleCoverage {
  role: Role;
  /** Key this role more than any other. */
  main: CompMember[];
  /** Have keyed this role, but it isn't their most-played one. */
  flex: CompMember[];
}

export interface RoleRisk {
  coverage: RoleCoverage[];
  groups: number;
  /** Groups if nobody plays anything but their main role -- the gap to `groups` is what flex players are holding up. */
  mainRoleGroups: number;
  /** Roles that stop there being one more group, and how many more players of that role it would take (null: more of this role alone wouldn't do it). */
  short: Array<{ role: Role; need: number }>;
  /** Raiders whose absence alone costs a whole group. */
  critical: CompMember[];
  /** People who can bring lust / a battle res (with any of their characters) -- fewer than `groups` means some groups go without. */
  lust: string[];
  bres: string[];
  /** How many different people are available (alts counted once). */
  people: number;
}

function hypothetical(role: Role, i: number): CompMember {
  return { name: `__extra-${role}-${i}`, class: '', roles: [{ role, spec: '', keys: 0 }], rio: 0, runs: [] };
}

/** What the roster is short on for Mythic+ groups, and who it can't do without. */
export function roleRisk(members: CompMember[]): RoleRisk {
  const groups = maxGroups(members);
  const coverage = ROLES.map((role) => ({
    role,
    main: members.filter((m) => m.roles[0].role === role),
    flex: members.filter((m) => m.roles[0].role !== role && roleOf(m, role)),
  }));
  const mainRoleGroups = maxGroups(members.map((m) => ({ ...m, roles: [m.roles[0]] })));
  // Lust and battle res across everyone available: how many groups could have one each.
  const brings = (id: UtilityId) =>
    people(members).filter((p) => members.some((m) => personOf(m) === personOf(p) && UTILITIES.find((u) => u.id === id)!.classes[m.class]));
  const lustBy = brings('lust');
  const bresBy = brings('bres');

  const short: RoleRisk['short'] = [];
  for (const role of ROLES) {
    // One more group needs at most 3 more of any role.
    let need: number | null = null;
    for (let k = 1; k <= 3 && need === null; k++) {
      const extra = Array.from({ length: k }, (_, i) => hypothetical(role, i));
      if (maxGroups([...members, ...extra]) > groups) need = k;
    }
    if (need !== null) short.push({ role, need });
  }
  short.sort((a, b) => a.need - b.need);

  const critical = groups === 0 ? [] : people(members).filter((p) => maxGroups(members.filter((x) => personOf(x) !== personOf(p))) < groups);
  return { coverage, groups, mainRoleGroups, short, critical, lust: lustBy.map((p) => p.name), bres: bresBy.map((p) => p.name), people: people(members).length };
}

export interface GroupFilters {
  /** Only groups this raider was in. */
  raider: string | null;
  /** Only groups with at least this many keys together (after the key filters below). */
  minKeys: number;
  /** Only keys completed on or after this ISO time. */
  since: string | null;
  minLevel: number;
  dungeon: string | null;
}

export const DEFAULT_GROUP_FILTERS: GroupFilters = { raider: null, minKeys: 2, since: null, minLevel: 0, dungeon: null };

/**
 * Guild groups as they look under these filters. Key filters (period, level, dungeon)
 * drop keys before groups are formed, so each group's timed record counts only the
 * matching keys; then groups are narrowed by raider and how many keys they share.
 */
export function filterGuildGroups(members: CompMember[], f: GroupFilters): GuildGroup[] {
  const keep = (r: MythicPlusRun) => (!f.since || r.completedAt >= f.since) && r.level >= f.minLevel && (!f.dungeon || r.dungeon === f.dungeon);
  return findGuildGroups(members.map((m) => ({ ...m, runs: m.runs.filter(keep) }))).filter(
    (g) => g.runs.length >= f.minKeys && (!f.raider || g.members.includes(f.raider)),
  );
}

/**
 * Who on the M+ list is coming to a calendar event. Names match without regard to case (the
 * calendar reports them without a realm). `maybe` answers (tentative) count only when asked.
 * `extra` are people coming who aren't on the list -- alts, or no keys this season.
 */
export function eventAvailability(
  memberNames: string[],
  invites: Array<{ name: string; answer: 'coming' | 'maybe' | 'no' }>,
  includeMaybe: boolean,
): { away: Set<string>; coming: string[]; maybe: string[]; extra: string[] } {
  const counts = (a: string) => a === 'coming' || (includeMaybe && a === 'maybe');
  const answerOf = new Map(invites.map((i) => [i.name.toLowerCase(), i.answer]));
  const onList = new Set(memberNames.map((n) => n.toLowerCase()));
  const coming = memberNames.filter((n) => answerOf.get(n.toLowerCase()) === 'coming');
  const maybe = memberNames.filter((n) => answerOf.get(n.toLowerCase()) === 'maybe');
  return {
    away: new Set(memberNames.filter((n) => !counts(answerOf.get(n.toLowerCase()) ?? 'no'))),
    coming,
    maybe,
    extra: invites.filter((i) => counts(i.answer) && !onList.has(i.name.toLowerCase())).map((i) => i.name),
  };
}
