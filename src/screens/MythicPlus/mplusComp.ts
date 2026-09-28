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
  /** Null when the tank/healer spot is left open for a PUG. */
  tank: Placed | null;
  healer: Placed | null;
  /** The DPS placed (fewer than 3 when some are PUG spots). */
  dps: Placed[];
  /** Spots left open for pick-up players, by role -- only with leftovers: 'pug'. */
  pugs: Role[];
  avgRio: number;
  /** Median of the members' best timed key in their recent runs -- a level this group can realistically aim for. Null when nobody has timed anything recently. */
  targetLevel: number | null;
  /** Every pair in the comp that has keyed together, best record first. */
  history: Array<{ a: string; b: string } & PairRecord>;
  /** How many officers are in the group, and whether that's over the cap (only an officer could fill a role). */
  officers: number;
  officersOver: boolean;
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

// Spending the last possible tank/healer for a later group on another role costs about half a top score.
const RESERVE_COST = 0.5;

/**
 * Greedy, strongest group first, filling tank, then healer, then three DPS. Each slot
 * goes to whoever fits it best: their score, how keys went when they ran with the people
 * already in, and a small cost for a role they don't key as most. It first works out how
 * many full groups the available raiders can make, and never makes a pick that would cost
 * one -- so a raider who can tank isn't spent on DPS in group 1 when group 3 needs a tank.
 * `maxOfficers` caps officers per group so they're spread out: null = no limit, 0 = officers
 * sit out. Officers who don't fit under the cap are left unplaced; a group only goes over it
 * when nobody else can fill a role, and is flagged.
 */
/**
 * What happens to people who don't make a complete group: left out, placed with someone
 * standing in for a role they don't play, or placed with the missing spots left open for PUGs.
 */
export type Leftovers = 'out' | 'standIn' | 'pug';

export function buildComps(
  members: CompMember[],
  groups: GuildGroup[],
  { maxOfficers = null, leftovers = 'out' }: { maxOfficers?: number | null; leftovers?: Leftovers } = {},
): { comps: Comp[]; bench: CompMember[] } {
  const pairs = pairRecords(groups);
  const maxRio = Math.max(1, ...members.map((m) => m.rio));
  // "None": officers sit this one out entirely.
  const sittingOut = maxOfficers === 0 ? members.filter((m) => m.officer) : [];
  let pool = members.filter((m) => !sittingOut.includes(m)).sort((a, b) => b.rio - a.rio);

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

  // Complete groups the roles allow first. With stand-ins, more groups of 5 until everyone's
  // in one; with PUGs, groups until everyone's placed, the gaps left open for pick-ups.
  const everyonePlays = leftovers !== 'out';
  let properCount = 0;
  while (canFill(pool, groupSlots(properCount + 1))) properCount++;
  const everyone = people(pool).length;
  const groupCount =
    leftovers === 'pug' ? Math.max(properCount, Math.ceil(everyone / SLOTS.length)) : leftovers === 'standIn' ? Math.max(properCount, Math.floor(everyone / SLOTS.length)) : properCount;

  const comps: Comp[] = [];
  // With PUGs, keep going until everyone's placed (someone who fits no open spot gets another group).
  for (let g = 0; leftovers === 'pug' ? pool.length > 0 && g < everyone : g < groupCount; g++) {
    groupsLeftAfterThis = Math.max(0, groupCount - g - 1);
    const team: Placed[] = [];
    const slotFill: Array<Placed | null> = [];
    SLOTS.forEach((role, i) => {
      // Only protect groups the roles can actually support; extra "everyone plays" groups take what's left.
      const rest = g < properCount ? [...SLOTS.slice(i + 1), ...groupSlots(properCount - g - 1)] : SLOTS.slice(i + 1);
      const underCap = (c: CompMember) => maxOfficers === null || !c.officer || team.filter((t) => t.member.officer).length < maxOfficers;
      // "Everyone plays": the look-ahead only protects complete groups, so also keep someone
      // who can tank or heal for a later group that would otherwise have nobody in that role.
      const reserveCost = (c: CompMember) => {
        if (!everyonePlays) return 0;
        let cost = 0;
        for (const r of ['tank', 'healer'] as Role[]) {
          if (r === role || !roleOf(c, r)) continue;
          const others = people(pool.filter((m) => personOf(m) !== personOf(c) && roleOf(m, r))).length;
          // Later groups, plus this group's own slot for that role if it's still to fill.
          const stillNeeded = Math.max(0, groupCount - g - 1) + (SLOTS.slice(i + 1).includes(r) ? 1 : 0);
          if (others < stillNeeded) cost += RESERVE_COST;
        }
        return cost;
      };
      const score = (c: CompMember) => fit(c, role, team) - reserveCost(c);
      const keepsRest = (c: CompMember) => canFill(pool.filter((m) => personOf(m) !== personOf(c)), rest);
      // Best first: right role, officer cap kept, later groups still possible -> ... -> anyone left.
      // The cap gives way only for a tank or healer nobody else can be (the group is then
      // flagged); a DPS slot never breaks it -- the officer sits out instead.
      const hasRole = (c: CompMember) => !!roleOf(c, role);
      const capBends = role !== 'dps';
      const tiers: Array<(c: CompMember) => boolean> = [
        (c) => hasRole(c) && underCap(c) && keepsRest(c),
        (c) => hasRole(c) && underCap(c),
        (c) => capBends && hasRole(c) && keepsRest(c),
        (c) => capBends && hasRole(c),
        (c) => leftovers === 'standIn' && underCap(c),
      ];
      let best: CompMember | null = null;
      for (const ok of tiers) {
        for (const c of pool) if (ok(c) && (!best || score(c) > score(best))) best = c;
        if (best) break;
      }
      if (!best) {
        slotFill.push(null); // nobody for this spot: a PUG spot (or, without PUGs, an incomplete group)
        return;
      }
      // Placing a character takes the person: their alts leave the pool too.
      const chosen: CompMember = best;
      pool = pool.filter((m) => personOf(m) !== personOf(chosen));
      const played = roleOf(chosen, role);
      const placed = { member: chosen, spec: played?.spec ?? chosen.roles[0].spec, offRole: chosen.roles[0].role !== role, noRole: !played };
      team.push(placed);
      slotFill.push(placed);
    });

    const history: Comp['history'] = [];
    for (let i = 0; i < team.length; i++) {
      for (let j = i + 1; j < team.length; j++) {
        const p = pairs.get(pairKey(team[i].member.name, team[j].member.name));
        if (p) history.push({ a: team[i].member.name, b: team[j].member.name, ...p });
      }
    }
    history.sort((x, y) => y.timed / y.runs - x.timed / x.runs || y.runs - x.runs);

    if (team.length === 0) break;
    if (team.length < SLOTS.length && leftovers !== 'pug') {
      pool.push(...team.map((t) => t.member));
      break;
    }
    const slotRole = (p: Placed) => SLOTS[slotFill.indexOf(p)];
    const officers = team.filter((t) => t.member.officer).length;
    comps.push({
      tank: slotFill[0],
      healer: slotFill[1],
      dps: slotFill.slice(2).filter((p): p is Placed => p !== null),
      pugs: SLOTS.filter((_, i) => slotFill[i] === null),
      missingRoles: team.flatMap((t) => (t.noRole ? [slotRole(t)] : [])),
      officers,
      officersOver: maxOfficers !== null && officers > maxOfficers,
      // Scored by what each plays here -- an off-role tank counts at their tank IO (PUG spots aren't counted).
      avgRio: Math.round(team.reduce((s, t) => s + scoreFor(t.member, slotRole(t)), 0) / team.length),
      targetLevel: median(team.map((t) => bestTimedLevel(t.member)).filter((l): l is number => l !== null)),
      history,
      utility: groupUtility(team.map((t) => ({ name: t.member.name, class: t.member.class }))),
    });
  }

  return { comps, bench: [...pool, ...sittingOut] };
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
