import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { RefreshButton } from '../shared/RefreshButton';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { Icon } from '../../design-system/Icon';
import { specIcon } from '../../scoring/specIcons';
import type { Role } from '../../scoring/types';
import type { AddonCalendar, AddonRaidGroup, CalendarEvent, MplusCharacter, MplusGuild } from '../../electron';
import type { MythicPlusRun } from '../../scoring/types';
import { useMythicPlus } from './useMythicPlus';
import { lastOnText, searchPlayers } from './playerSearch';
import { isOfficerRank, OFFICER_RANK_MAX, GUILD_RANKS, rankName } from './guildRanks';
import { addScoredRoles, scoreFor, buildComps, DEFAULT_GROUP_FILTERS, eventAvailability, filterGuildGroups, findGuildGroups, isTimingGroup, keyRoles, roleRisk, type Comp, type GroupFilters, type GroupStyle, type Leftovers, type CompMember, type GuildGroup, type Placed, type RoleRisk } from './mplusComp';

const ROLE_LABEL: Record<Role, string> = { tank: 'Tank', healer: 'Healer', dps: 'DPS' };

function rolesLabel(m: CompMember): string {
  return m.roles.map((r) => (m.roleScores?.[r.role] ? `${ROLE_LABEL[r.role]} ${Math.round(m.roleScores[r.role])}` : ROLE_LABEL[r.role])).join(' / ');
}

/** Every spec they have a score in this season, for a hover. */
function specsTitle(m: CompMember): string {
  return m.specScores?.length ? `IO by spec: ${m.specScores.map((x) => `${x.spec} ${Math.round(x.score)}`).join(', ')}` : '';
}

function rateColor(timed: number, runs: number): string {
  const rate = timed / runs;
  if (rate >= 0.75) return 'var(--status-success)';
  if (rate >= 0.5) return 'var(--status-warning)';
  return 'var(--status-danger)';
}

function Record({ timed, runs }: { timed: number; runs: number }) {
  return (
    <span style={{ fontFamily: 'var(--font-mono)', color: rateColor(timed, runs), whiteSpace: 'nowrap' }}>
      {timed}/{runs} timed
    </span>
  );
}

function SectionTitle({ children, help }: { children: ReactNode; help: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '32px 0 12px', fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-m)', fontWeight: 600, letterSpacing: '.04em', color: 'var(--text-strong)' }}>
      {children}
      <HelpTooltip text={help} />
    </div>
  );
}

function Collapsible({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '32px 0 12px' }}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-m)', fontWeight: 600, letterSpacing: '.04em', color: 'var(--text-strong)' }}
        >
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} color="var(--text-gold)" />
          {title}
        </button>
        <HelpTooltip text={help} />
      </div>
      {open && children}
    </>
  );
}

function PugLine({ slot }: { slot: Role }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
      <div style={{ width: 22, height: 22, borderRadius: 2, border: '1px dashed var(--border-hairline)' }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>PUG</div>
        <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{ROLE_LABEL[slot]} · open spot for a pick-up player</div>
      </div>
    </div>
  );
}

function MemberLine({ p, slot }: { p: Placed; slot: Role }) {
  const m = p.member;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
      <img src={specIcon(p.spec, m.class)} alt="" style={{ width: 22, height: 22, borderRadius: 2, border: '1px solid var(--border-hairline)' }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ color: 'var(--text-strong)', fontWeight: 600 }} title={specsTitle(m)}>
          {m.name}
        </div>
        <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
          {ROLE_LABEL[slot]} · {p.spec} {m.class}
          {m.officer && <span style={{ color: 'var(--text-gold)' }}> · Officer</span>}
          {p.noRole && <span style={{ color: 'var(--status-danger)' }}> · standing in, not their role</span>}
          {p.offRole && !p.noRole && (
            <span style={{ color: 'var(--status-warning)' }} title={`Has played ${ROLE_LABEL[slot]} in ${m.roles.find((r) => r.role === slot)?.keys ?? 0} of their keys this season`}>
              {' '}· usually {ROLE_LABEL[m.roles[0].role]}
              {m.roleScores?.[m.roles[0].role] ? ` (${Math.round(m.roleScores[m.roles[0].role])})` : ''}
            </span>
          )}
        </div>
      </div>
      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-gold)' }} title={`IO as ${ROLE_LABEL[slot]}`}>
        {Math.round(scoreFor(m, slot))}
      </span>
    </div>
  );
}

function CompCard({ comp, index }: { comp: Comp; index: number }) {
  return (
    <div className="crd-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-m)', fontWeight: 600, color: 'var(--text-strong)' }}>Group {index + 1}</div>
        <div style={{ marginLeft: 'auto', fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
          avg <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-gold)' }}>{comp.avgRio}</span>
          {comp.targetLevel !== null && (
            <>
              {' · aim for '}
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-strong)' }}>+{comp.targetLevel}</span>
            </>
          )}
        </div>
      </div>
      <div>
        {comp.tank ? <MemberLine p={comp.tank} slot="tank" /> : <PugLine slot="tank" />}
        {comp.healer ? <MemberLine p={comp.healer} slot="healer" /> : <PugLine slot="healer" />}
        {comp.dps.map((d) => (
          <MemberLine key={d.member.name} p={d} slot="dps" />
        ))}
        {comp.pugs
          .filter((r) => r === 'dps')
          .map((_, i) => (
            <PugLine key={`pug-dps-${i}`} slot="dps" />
          ))}
      </div>
      {comp.pugs.length > 0 && (
        <div style={{ fontSize: 'var(--text-micro)', color: 'var(--status-warning)' }}>
          PUG {comp.pugs.length} spot{comp.pugs.length === 1 ? '' : 's'}: {comp.pugs.map((r) => ROLE_LABEL[r]).join(', ')}
        </div>
      )}
      {comp.missingRoles.length > 0 && (
        <div style={{ fontSize: 'var(--text-micro)', color: 'var(--status-danger)' }}>
          No {comp.missingRoles.map((r) => ROLE_LABEL[r].toLowerCase()).join(' or ')} for this group -- someone is standing in.
        </div>
      )}
      {comp.officersOver && (
        <div style={{ fontSize: 'var(--text-micro)', color: 'var(--status-warning)' }}>
          {comp.officers} officers here, over the limit -- no one else could fill the tank or healer spot.
        </div>
      )}
      <UtilityRow utility={comp.utility} />
      <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 10, fontSize: 'var(--text-body-s)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {comp.history.length === 0 ? (
          <span style={{ color: 'var(--text-faint)' }}>No one here has keyed together recently.</span>
        ) : (
          comp.history.map((h) => (
            <div key={`${h.a}|${h.b}`} style={{ display: 'flex', gap: 8 }}>
              <span style={{ color: 'var(--text-muted)' }}>
                {h.a} + {h.b}
              </span>
              <span style={{ marginLeft: 'auto' }}>
                <Record timed={h.timed} runs={h.runs} />
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const PLURAL: Record<Role, string> = { tank: 'tanks', healer: 'healers', dps: 'DPS' };

function names(ms: CompMember[]): string {
  return ms.map((m) => m.name).join(', ');
}

function RoleRiskPanel({ risk }: { risk: RoleRisk }) {
  const flexHeld = risk.groups - risk.mainRoleGroups;
  const findings: Array<{ tone: 'danger' | 'warning' | 'muted'; text: string }> = [];
  if (risk.groups === 0) findings.push({ tone: 'danger', text: 'Not enough available raiders for a single full group.' });
  for (const s of risk.short) {
    findings.push({
      tone: s === risk.short[0] ? 'danger' : 'warning',
      text: `Short on ${PLURAL[s.role]}: ${s.need} more ${s.need === 1 ? (s.role === 'dps' ? 'DPS' : s.role) : PLURAL[s.role]} would make group ${risk.groups + 1}.`,
    });
  }
  if (flexHeld > 0) {
    findings.push({ tone: 'warning', text: `${flexHeld} of the ${risk.groups} groups only ${flexHeld === 1 ? 'exists' : 'exist'} because someone plays a role they don't usually key as. With main roles only: ${risk.mainRoleGroups}.` });
  }
  for (const [label, who] of [['lust', risk.lust], ['a battle res', risk.bres]] as const) {
    if (risk.groups > 0 && who.length < risk.groups) {
      findings.push({ tone: 'danger', text: `Only ${who.length} ${who.length === 1 ? 'person' : 'people'} can bring ${label}${who.length ? ` (${who.join(', ')})` : ''} -- ${risk.groups - who.length} of the ${risk.groups} groups will go without.` });
    }
  }
  if (risk.critical.length && risk.critical.length === risk.people) {
    findings.push({ tone: 'warning', text: `No one to spare: exactly ${risk.groups * 5} people for ${risk.groups} groups, so anyone missing costs a group.` });
  } else if (risk.critical.length > 8) {
    findings.push({ tone: 'warning', text: `${risk.critical.length} people can't be spared -- if any one of them is out, you lose a group. Mostly: ${names(risk.critical.slice(0, 6))}, …` });
  } else if (risk.critical.length) {
    findings.push({ tone: 'warning', text: `Can't do without: ${names(risk.critical)} -- if any one of them is out, you lose a group.` });
  }

  const toneColor = { danger: 'var(--status-danger)', warning: 'var(--status-warning)', muted: 'var(--text-muted)' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
        {risk.coverage.map((c) => {
          const isShort = risk.short[0]?.role === c.role;
          return (
            <div key={c.role} className="crd-card" style={{ padding: 16, border: isShort ? '1px solid var(--status-danger)' : undefined }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-m)', fontWeight: 600, color: 'var(--text-strong)' }}>{ROLE_LABEL[c.role]}</div>
                <div style={{ marginLeft: 'auto', fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-strong)' }}>{c.main.length}</span> main
                  {c.flex.length > 0 && (
                    <>
                      {' + '}
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-strong)' }}>{c.flex.length}</span> flex
                    </>
                  )}
                  {' · '}
                  {c.role === 'dps' ? 3 : 1} per group
                </div>
              </div>
              <div style={{ marginTop: 8, fontSize: 'var(--text-body-s)', lineHeight: 1.6, color: 'var(--text-body)' }}>{c.main.length ? names(c.main) : <span style={{ color: 'var(--text-faint)' }}>Nobody</span>}</div>
              {c.flex.length > 0 && (
                <div style={{ marginTop: 4, fontSize: 'var(--text-micro)', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                  Flex: {c.flex.map((m) => `${m.name} (${m.roles.find((r) => r.role === c.role)?.keys ?? 0} of ${m.roles.reduce((s, r) => s + r.keys, 0)} keys)`).join(', ')}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--text-body-s)' }}>
        <div style={{ color: 'var(--text-strong)' }}>
          Enough for <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-gold)' }}>{risk.groups}</span> full group{risk.groups === 1 ? '' : 's'}.{' '}
          <span style={{ color: 'var(--text-muted)' }}>
            Lust: {risk.lust.length} {risk.lust.length === 1 ? 'person' : 'people'} · Battle res: {risk.bres.length}
          </span>
        </div>
        {findings.map((f, i) => (
          <div key={i} style={{ color: toneColor[f.tone] }}>
            {f.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function GroupRow({ g }: { g: GuildGroup }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderTop: '1px solid var(--border-hairline)' }}>
      <div
        className="raider-row"
        onClick={() => setOpen(!open)}
        style={{ display: 'grid', gridTemplateColumns: '1fr 100px 110px 90px', gap: 12, alignItems: 'center', padding: '9px 18px', cursor: 'pointer', fontSize: 'var(--text-body-s)' }}
      >
        <div style={{ color: 'var(--text-strong)', fontWeight: 600 }}>{g.members.join(', ')}</div>
        <div style={{ textAlign: 'right' }}>
          <Record timed={g.timed} runs={g.runs.length} />
        </div>
        <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{g.bestTimed !== null ? `best +${g.bestTimed}` : 'none timed'}</div>
        <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{g.lastRunAt.slice(0, 10)}</div>
      </div>
      {open && (
        <div style={{ padding: '8px 18px 12px 36px', background: 'var(--surface-raised)', boxShadow: 'var(--inset-well)', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--text-body-s)' }}>
          {g.runs.map((r) => (
            <a key={r.id} href={r.url || undefined} target="_blank" rel="noreferrer" title={r.url ? 'Open on Raider.IO' : 'From the dungeon history on Raider.IO -- no run page for this key'} style={{ display: 'flex', gap: 10, borderBottom: 'none', textDecoration: 'none', cursor: r.url ? 'pointer' : 'default' }}>
              <span style={{ color: 'var(--text-strong)' }}>{r.dungeon}</span>
              <span style={{ fontFamily: 'var(--font-mono)' }}>+{r.level}</span>
              <span style={{ color: r.upgrades > 0 ? 'var(--status-success)' : 'var(--text-faint)' }}>{r.upgrades > 0 ? `timed (+${r.upgrades})` : 'depleted'}</span>
              <span style={{ color: 'var(--text-muted)' }}>{r.lineup.map((w) => `${w.name} ${w.spec ?? (w.role ? ROLE_LABEL[w.role] : '')}`.trim()).join(' · ')}</span>
              <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{r.completedAt.slice(0, 10)}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIODS: Array<{ label: string; days: number | null }> = [
  { label: 'All season', days: null },
  { label: 'Last 4 weeks', days: 28 },
  { label: 'Last 2 weeks', days: 14 },
];
const MIN_KEYS = [1, 2, 3, 5];
const MIN_LEVELS = [0, 5, 8, 10, 12];

const selectStyle = {
  padding: '7px 10px',
  border: '1px solid var(--border-hairline)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--surface-raised)',
  color: 'var(--text-body)',
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--text-body-s)',
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="crd-eyebrow">{label}</span>
      {children}
    </label>
  );
}

function GroupFilterBar({ members, filters, onChange, shown }: { members: CompMember[]; filters: GroupFilters; onChange: (f: GroupFilters) => void; shown: number }) {
  const set = (patch: Partial<GroupFilters>) => onChange({ ...filters, ...patch });
  const dungeons = useMemo(() => [...new Set(members.flatMap((m) => m.runs.map((r) => r.dungeon)))].sort(), [members]);
  const raiders = useMemo(() => members.map((m) => m.name).sort((a, b) => a.localeCompare(b)), [members]);
  // The period is stored as a date, so remember which option picked it.
  const [periodDays, setPeriodDays] = useState<number | null>(null);
  const isDefault = JSON.stringify(filters) === JSON.stringify(DEFAULT_GROUP_FILTERS);

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 14 }}>
      <Field label="Raider">
        <select style={selectStyle} value={filters.raider ?? ''} onChange={(e) => set({ raider: e.target.value || null })}>
          <option value="">Anyone</option>
          {raiders.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Keys together">
        <select style={selectStyle} value={filters.minKeys} onChange={(e) => set({ minKeys: Number(e.target.value) })}>
          {MIN_KEYS.map((n) => (
            <option key={n} value={n}>
              {n}+
            </option>
          ))}
        </select>
      </Field>
      <Field label="Period">
        <select
          style={selectStyle}
          value={periodDays ?? ''}
          onChange={(e) => {
            const days = e.target.value ? Number(e.target.value) : null;
            setPeriodDays(days);
            set({ since: days === null ? null : new Date(Date.now() - days * DAY_MS).toISOString() });
          }}
        >
          {PERIODS.map((p) => (
            <option key={p.label} value={p.days ?? ''}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Key level">
        <select style={selectStyle} value={filters.minLevel} onChange={(e) => set({ minLevel: Number(e.target.value) })}>
          {MIN_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l === 0 ? 'Any' : `+${l} and up`}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Dungeon">
        <select style={selectStyle} value={filters.dungeon ?? ''} onChange={(e) => set({ dungeon: e.target.value || null })}>
          <option value="">All dungeons</option>
          {dungeons.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </Field>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 8, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
        <span>
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-strong)' }}>{shown}</span> group{shown === 1 ? '' : 's'}
        </span>
        {!isDefault && (
          <button
            type="button"
            onClick={() => {
              setPeriodDays(null);
              onChange(DEFAULT_GROUP_FILTERS);
            }}
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text-gold)', font: 'inherit' }}
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

interface SourceChar {
  name: string;
  class: string;
  spec: string;
  role: Role;
  rio: number;
  runs: MythicPlusRun[];
  seasonKeys: number | null;
  person?: string;
  typed?: boolean;
  /** Last login (ms) from Blizzard, for the search index; null when unknown. */
  lastLogin: number | null;
  /** Guild rank number (0 = Guild Officer); null outside the guild index. */
  rank?: number | null;
  roleScores?: Record<Role, number> | null;
  specScores?: Array<{ spec: string; score: number }>;
}

function fromMplus(c: MplusCharacter): SourceChar {
  return { name: c.name, class: c.class, spec: c.spec, role: c.role, rio: c.rioCurrent, runs: c.mythicPlusSeasonRuns, seasonKeys: c.mythicPlusSeasonKeys, person: c.person, lastLogin: c.lastLogin ?? null, rank: c.rank ?? null, roleScores: c.roleScores ?? null, specScores: c.specScores ?? [] };
}

// Characters an officer added by name stay on this PC between visits -- a convenience, so
// it's fine if the browser storage isn't there.
const ADDED_KEY = 'mplusComp.added';
function loadAdded(): MplusCharacter[] {
  try {
    const raw = localStorage.getItem(ADDED_KEY);
    return raw ? (JSON.parse(raw) as MplusCharacter[]) : [];
  } catch {
    return [];
  }
}
function saveAdded(chars: MplusCharacter[]): void {
  try {
    localStorage.setItem(ADDED_KEY, JSON.stringify(chars));
  } catch {
    // not saved; they'd just type it again
  }
}

/** "Name", "Name-Realm" or "Name-RealmWithoutSpaces" (as the calendar writes it) -> name + realm. */
export function parseCharacter(input: string): { name: string; realm: string | null } {
  const [name, ...rest] = input.trim().split('-');
  const realm = rest.join('-').trim();
  return { name: name.trim(), realm: realm ? realm.replace(/([a-z])([A-Z])/g, '$1 $2') : null };
}

const RAID_GROUP_KEY = 'raid-group';

const STYLE_CHOICES: Array<{ value: GroupStyle; label: string; explain: string }> = [
  { value: 'best', label: 'Best overall', explain: 'The best set of groups taken together: IO in their roles, who has timed keys together, lust, battle res and the rest.' },
  { value: 'even', label: 'Even groups (helping people get IO)', explain: 'Groups as close in strength as possible, so every group can time its keys -- for events that help people get IO.' },
  { value: 'push', label: 'Push (strongest first)', explain: 'The strongest group you can make first, then the next strongest from who is left -- for competitive pushes. Every group still gets lust and a battle res where possible.' },
];

const LEFTOVER_CHOICES: Array<{ value: Leftovers; label: string; explain: string }> = [
  { value: 'out', label: 'Leave them out', explain: "Only complete groups -- a tank, a healer and three DPS. Anyone who doesn't fit one is listed under the groups as not placed." },
  { value: 'pug', label: 'PUG the open spots', explain: 'Everyone gets a group. Complete groups come first; a group short of a tank, a healer or a fifth player shows those spots as PUG, to fill with pick-up players.' },
  { value: 'standIn', label: 'Stand-ins (no PUGs)', explain: 'Groups of 5 from your own people only. A group with nobody left who can tank or heal gets someone playing a role they don\'t usually play, marked in red. A remainder under 5 is listed as not placed.' },
];

function eventKeyOf(e: CalendarEvent): string {
  return `${e.start}|${e.title}`;
}

function eventLabel(e: CalendarEvent): string {
  const [date, time] = e.start.split('T');
  const day = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const coming = e.invites?.filter((i) => i.answer === 'coming').length;
  return `${day} ${time} · ${e.title}${coming !== undefined ? ` (${coming} coming)` : ''}`;
}

function ageText(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)} days ago`;
}

function EventPicker({
  raidGroup,
  calendar,
  eventKey,
  onPick,
  includeMaybe,
  onIncludeMaybe,
  selected,
  result,
  onLookUp,
}: {
  raidGroup: AddonRaidGroup | null;
  calendar: AddonCalendar | null;
  eventKey: string;
  onPick: (key: string) => void;
  includeMaybe: boolean;
  onIncludeMaybe: (v: boolean) => void;
  selected: CalendarEvent | null;
  result: ReturnType<typeof eventAvailability> | null;
  onLookUp: (names: string[]) => Promise<void>;
}) {
  const [lookingUp, setLookingUp] = useState(false);
  if (!calendar && !raidGroup) {
    return (
      <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', lineHeight: 1.6, maxWidth: 720 }}>
        Nothing from the game yet. In game, with the Guild Tools Loot TEST addon on: <code>/gtloottest raid</code> in your group, or <code>/gtloottest calendar</code>, then <code>/reload</code>. Until then, search for players below.
      </div>
    );
  }
  const upcoming = (calendar?.events ?? []).filter((e) => e.start >= new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 16));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
        <select style={{ ...selectStyle, minWidth: 320 }} value={eventKey} onChange={(e) => onPick(e.target.value)}>
          <option value="">No event -- search for players</option>
          {raidGroup && (
            <option value={RAID_GROUP_KEY}>
              {raidGroup.inRaid ? 'Your raid group' : 'Your party'} -- {raidGroup.members.length} players (captured {ageText(raidGroup.capturedAt)})
            </option>
          )}
          {upcoming.map((e) => (
            <option key={eventKeyOf(e)} value={eventKeyOf(e)}>
              {eventLabel(e)}
            </option>
          ))}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={includeMaybe} onChange={(e) => onIncludeMaybe(e.target.checked)} />
          Count tentative as coming
        </label>
        <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>
          {calendar ? `Calendar read ${ageText(calendar.scannedAt)} · ${upcoming.length} upcoming event${upcoming.length === 1 ? '' : 's'}` : 'No calendar saved yet (/gtloottest calendar)'}
        </span>
      </div>
      {selected && !selected.invites && (
        <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--status-warning)' }}>No sign-up list for this event ({selected.note ?? 'none saved'}), so everyone is shown.</div>
      )}
      {result && (
        <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', lineHeight: 1.6 }}>
          <span style={{ color: 'var(--text-strong)' }}>{result.coming.length}</span> on the M+ list coming
          {result.maybe.length > 0 && (
            <>
              {' · '}
              <span style={{ color: 'var(--status-warning)' }}>
                tentative: {result.maybe.join(', ')}
                {includeMaybe ? ' (counted)' : ' (not counted)'}
              </span>
            </>
          )}
          {result.extra.length > 0 && (
            <>
              {' · '}also coming, not in the pool yet: {result.extra.join(', ')}{' '}
              <button
                type="button"
                disabled={lookingUp}
                onClick={async () => {
                  setLookingUp(true);
                  const full = new Map((selected?.invites ?? []).map((i) => [i.name, i.fullName]));
                  await onLookUp(result.extra.map((n) => full.get(n) ?? n));
                  setLookingUp(false);
                }}
                style={{ background: 'none', border: 0, padding: 0, cursor: lookingUp ? 'wait' : 'pointer', color: 'var(--text-gold)', font: 'inherit' }}
              >
                {lookingUp ? 'looking them up…' : 'Look them up'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function PlayerSearch({
  index,
  picked,
  onPick,
  onLookUp,
  note,
}: {
  index: Array<CompMember & { lastLogin: number | null; rank: number | null }>;
  picked: Set<string>;
  onPick: (name: string) => void;
  onLookUp: (input: string) => Promise<string | null>;
  note: string;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const matches = useMemo(() => searchPlayers(index, text, picked), [index, text, picked]);
  const lookUp = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setMessage(null);
    const err = await onLookUp(text);
    setBusy(false);
    if (err) setMessage(err);
    else setText('');
  };
  const choose = (name: string) => {
    onPick(name);
    setText('');
    setMessage(null);
  };
  const showLookUp = text.trim().length >= 2;
  return (
    <div style={{ position: 'relative', maxWidth: 560 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input
          type="text"
          placeholder="Search players… (Name, or Name-Realm for anyone else)"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMessage(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (matches[0]) choose(matches[0].name);
              else void lookUp();
            } else if (e.key === 'Escape') setText('');
          }}
          style={{ ...selectStyle, flex: 1 }}
        />
      </div>
      <div style={{ marginTop: 4, fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{note}</div>
      {message && <div style={{ marginTop: 4, fontSize: 'var(--text-body-s)', color: 'var(--status-warning)' }}>{message}</div>}
      {(matches.length > 0 || showLookUp) && (
        <div
          className="crd-card"
          style={{ position: 'absolute', zIndex: 5, top: 38, left: 0, right: 0, padding: 4, display: 'flex', flexDirection: 'column', boxShadow: 'var(--shadow-2, 0 8px 24px rgba(0,0,0,.5))' }}
        >
          {matches.map((m) => (
            <button
              key={m.name}
              type="button"
              onClick={() => choose(m.name)}
              className="raider-row"
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: 'none', border: 0, cursor: 'pointer', color: 'var(--text-body)', font: 'inherit', fontSize: 'var(--text-body-s)', textAlign: 'left' }}
            >
              <img src={specIcon(m.roles[0].spec, m.class)} alt="" style={{ width: 18, height: 18, borderRadius: 2 }} />
              <span style={{ color: 'var(--text-strong)', fontWeight: 600 }}>{m.name}</span>
              <span style={{ color: 'var(--text-muted)' }}>
                {m.class} · {rolesLabel(m)}
              </span>
              {rankName(m.rank) && <span style={{ fontSize: 'var(--text-micro)', color: m.officer ? 'var(--text-gold)' : 'var(--text-faint)' }}>{rankName(m.rank)}</span>}
              <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', color: m.rio ? 'var(--text-gold)' : 'var(--text-faint)' }}>{m.rio ? m.rio : 'no keys'}</span>
              <span style={{ minWidth: 92, textAlign: 'right', fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{lastOnText(m.lastLogin)}</span>
            </button>
          ))}
          {showLookUp && (
            <button
              type="button"
              onClick={() => void lookUp()}
              disabled={busy}
              style={{ padding: '6px 8px', background: 'none', border: 0, borderTop: matches.length ? '1px solid var(--border-hairline)' : 0, cursor: busy ? 'wait' : 'pointer', color: 'var(--text-gold)', font: 'inherit', fontSize: 'var(--text-body-s)', textAlign: 'left' }}
            >
              {busy ? 'Looking up… (a few seconds)' : `Look up “${text.trim()}” on Raider.IO`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function UtilityRow({ utility }: { utility: Comp['utility'] }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {utility.utilities.map((u) => {
        const have = u.by.length > 0;
        const key = u.id === 'lust' || u.id === 'bres';
        return (
          <span
            key={u.id}
            title={have ? u.by.map((b) => `${b.name}: ${b.ability}`).join('\n') : `Nobody in this group brings ${u.label.toLowerCase()}`}
            style={{
              padding: '2px 7px',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${have ? 'var(--border-hairline)' : key ? 'var(--status-danger)' : 'var(--border-hairline)'}`,
              fontSize: 'var(--text-micro)',
              color: have ? 'var(--text-body)' : key ? 'var(--status-danger)' : 'var(--text-faint)',
              textDecoration: have ? 'none' : 'line-through',
              fontWeight: key ? 600 : 400,
            }}
          >
            {have ? '✓ ' : '✗ '}
            {u.label}
          </span>
        );
      })}
      {utility.buffs.length > 0 && <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-muted)', alignSelf: 'center' }}>Buffs: {utility.buffs.join(', ')}</span>}
    </div>
  );
}

function GroupList({ groups, empty }: { groups: GuildGroup[]; empty: string }) {
  if (!groups.length) return <div style={{ padding: 24, border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)', fontSize: 'var(--text-body-s)' }}>{empty}</div>;
  return (
    <div className="crd-card" style={{ padding: 0, overflow: 'hidden' }}>
      {groups.map((g) => (
        <GroupRow key={g.members.join('|')} g={g} />
      ))}
    </div>
  );
}

export function MythicPlusComp() {
  const mp = useMythicPlus();
  // Who's playing: starts empty; filled by picking an event or searching.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [calendar, setCalendar] = useState<AddonCalendar | null>(null);
  const [eventKey, setEventKey] = useState('');
  const [includeMaybe, setIncludeMaybe] = useState(false);
  const [raidGroup, setRaidGroup] = useState<AddonRaidGroup | null>(null);
  useEffect(() => {
    void window.electronAPI?.getAddonCalendar?.().then(setCalendar);
    void window.electronAPI?.getAddonRaidGroup?.().then(setRaidGroup);
  }, []);
  // The captured group reads like an event everyone in it has accepted.
  const raidEvent: CalendarEvent | null = useMemo(
    () =>
      raidGroup && {
        title: raidGroup.inRaid ? 'Your raid group' : 'Your party',
        start: new Date(raidGroup.capturedAt).toISOString().slice(0, 16),
        calendarType: 'RAID_GROUP',
        note: null,
        invites: raidGroup.members.map((m) => ({ name: m.name, fullName: m.fullName, className: m.className, status: m.online ? 'in group' : 'offline', answer: 'coming' as const })),
      },
    [raidGroup],
  );
  const selectedEvent = eventKey === RAID_GROUP_KEY ? raidEvent : (calendar?.events.find((e) => eventKeyOf(e) === eventKey) ?? null);
  // Splitting a whole group up means everyone gets a group, so switch that on with it.
  // What to do with people who don't make a complete group -- see LEFTOVER_CHOICES.
  const [leftovers, setLeftovers] = useState<Leftovers>('out');
  const [groupStyle, setGroupStyle] = useState<GroupStyle>('best');
  useEffect(() => {
    if (eventKey === RAID_GROUP_KEY) setLeftovers('pug');
  }, [eventKey]);

  // Who's in the pool: every guild member with keys this season (the proxy rebuilds that
  // list in the background, see mplusGuild.cjs), falling back to the raid roster until the
  // first list exists -- plus anyone an officer typed in.
  const [guild, setGuild] = useState<MplusGuild | null>(null);
  const [added, setAdded] = useState<MplusCharacter[]>(loadAdded);
  useEffect(() => {
    void window.electronAPI?.getMplusGuild?.().then(setGuild);
  }, []);
  useEffect(() => saveAdded(added), [added]);
  const source: SourceChar[] = useMemo(() => {
    const base: SourceChar[] = guild?.characters.length
      ? guild.characters.map(fromMplus)
      : mp.rows.map((r) => ({ name: r.name, class: r.class, spec: r.spec, role: r.role, rio: r.rioCurrent, runs: r.seasonRuns, seasonKeys: r.seasonKeys, lastLogin: null, roleScores: r.roleScores, specScores: r.specScores }));
    const names = new Set(base.map((c) => c.name.toLowerCase()));
    return [...base, ...added.filter((a) => !names.has(a.name.toLowerCase())).map((a) => ({ ...fromMplus(a), typed: true }))];
  }, [guild, mp.rows, added]);

  // Everyone in the index is searchable, keys or not (someone new to keys can still come along).
  const members: CompMember[] = useMemo(
    () =>
      source.map((r) => ({
        name: r.name,
        class: r.class,
        roles: addScoredRoles(keyRoles(r.runs, { role: r.role, spec: r.spec }), r.roleScores, r.specScores),
        rio: Math.round(r.rio),
        runs: r.runs,
        person: r.person,
        officer: isOfficerRank(r.rank),
        roleScores: r.roleScores ?? null,
        specScores: r.specScores ?? [],
      })),
    [source],
  );
  // How much of the season we can actually see -- Raider.IO doesn't list every key (see mplusRunArchive.cjs).
  const coverage = useMemo(() => {
    const counted = source.filter((r) => r.seasonKeys !== null);
    if (!counted.length) return null;
    return { seen: counted.reduce((s, r) => s + Math.min(r.runs.length, r.seasonKeys!), 0), total: counted.reduce((s, r) => s + r.seasonKeys!, 0) };
  }, [source]);
  const addCharacter = async (input: string): Promise<string | null> => {
    const { name, realm } = parseCharacter(input);
    if (!name) return 'Type a character name, or Name-Realm.';
    const found = await window.electronAPI?.lookupMplusCharacter?.(name, realm ?? undefined);
    if (!found) return `Raider.IO doesn't know ${input.trim()}${realm ? '' : ' on the guild realm -- try Name-Realm'}.`;
    setAdded((prev) => [...prev.filter((a) => a.key !== found.key), found]);
    setPicked((prev) => new Set(prev).add(found.name));
    return null;
  };
  const lastLoginOf = useMemo(() => new Map(source.map((c) => [c.name, c.lastLogin])), [source]);
  const rankOf = useMemo(() => new Map(source.map((c) => [c.name, c.rank ?? null])), [source]);
  const searchIndex = useMemo(() => members.map((m) => ({ ...m, lastLogin: lastLoginOf.get(m.name) ?? null, rank: rankOf.get(m.name) ?? null })), [members, lastLoginOf, rankOf]);
  const pick = (name: string) => setPicked((prev) => new Set(prev).add(name));
  const unpick = (name: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.delete(name);
      return next;
    });
  const groups = useMemo(() => findGuildGroups(members), [members]);
  const available = useMemo(() => members.filter((m) => picked.has(m.name)), [members, picked]);
  // Officers per group is a cap, to spread them out: null = no limit, 0 = officers sit out.
  const [maxOfficers, setMaxOfficers] = useState<number | null>(null);
  const { comps, bench } = useMemo(() => buildComps(available, groups, { maxOfficers, leftovers, style: groupStyle }), [available, groups, maxOfficers, leftovers, groupStyle]);
  const officersLeftOut = useMemo(() => bench.filter((m) => m.officer).length, [bench]);
  const officersPlaying = useMemo(() => new Set(available.filter((m) => m.officer).map((m) => m.person ?? m.name)).size, [available]);
  const risk = useMemo(() => roleRisk(available), [available]);
  const [filters, setFilters] = useState<GroupFilters>(DEFAULT_GROUP_FILTERS);
  const shownGroups = useMemo(() => filterGuildGroups(members, filters), [members, filters]);
  const timing = shownGroups.filter(isTimingGroup);
  const notTiming = shownGroups.filter((g) => !isTimingGroup(g));

  const eventResult = useMemo(
    () => (selectedEvent?.invites ? eventAvailability(members.map((m) => m.name), selectedEvent.invites, includeMaybe) : null),
    [selectedEvent, members, includeMaybe],
  );
  // Picking an event (or changing whether tentative counts) replaces who's playing with its
  // sign-ups; searching adds from there. Keyed on the choice only, so a lookup that grows the
  // index doesn't undo anyone added by hand.
  useEffect(() => {
    if (eventResult) setPicked(new Set(members.map((m) => m.name).filter((n) => !eventResult.away.has(n))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventKey, includeMaybe]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 6, backgroundColor: 'rgba(18,16,12,.92)', backdropFilter: 'var(--blur-panel)', borderBottom: '1px solid var(--border-soft)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', borderBottom: 'none' }} title="Back to Guild Tools">
            <Crest size={42} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.06em', color: 'var(--text-strong)', lineHeight: 1.1 }}>
                M+ Comp
                <HelpTooltip text="Suggested Mythic+ groups built from Raider.IO score and how keys went when these raiders ran together." />
              </div>
            </div>
          </Link>
          <div style={{ flex: 1 }} />
          <RefreshButton onRefresh={mp.refresh} refreshing={mp.refreshing} />
        </div>
      </header>

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        <p style={{ margin: 0, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', maxWidth: 720, lineHeight: 1.6 }}>
          Groups are one tank, one healer and three DPS, strongest first. Each pick weighs the raider's Raider.IO score against how keys went when they ran with the others. Raiders can fill any role they've played in keys this season (which may not be their raid role), with their most-played role preferred.
        </p>
        {!mp.loading && (
          <p style={{ margin: '8px 0 0', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', maxWidth: 720, lineHeight: 1.6 }}>
            {coverage ? (
              <>
                Seeing <span style={{ color: 'var(--text-strong)', fontFamily: 'var(--font-mono)' }}>{coverage.seen}</span> of{' '}
                <span style={{ color: 'var(--text-strong)', fontFamily: 'var(--font-mono)' }}>{coverage.total}</span> keys the roster has run this season ({Math.round((100 * coverage.seen) / Math.max(1, coverage.total))}%).
              </>
            ) : (
              'Only each raider’s last 10 keys are available right now.'
            )}{' '}
            <HelpTooltip text="Raider.IO doesn't list every key: only recent keys, dungeon bests, and the highest keys overall and this week and last week. Guild Tools keeps every key it sees, so this fills in as the season goes on." />
          </p>
        )}

        {mp.loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
        ) : members.length === 0 ? (
          <div style={{ marginTop: 24, padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>No one on the roster has a Mythic+ score this season.</div>
        ) : (
          <>
            <SectionTitle help="Upcoming events from the in-game calendar, read by the Guild Tools Loot TEST addon (it reads the calendar when you log in, or when you type /gtloottest calendar, and Guild Tools sees it after a /reload or logout). Picking one marks everyone who hasn't accepted or signed up as unavailable.">Event</SectionTitle>
            <EventPicker
              raidGroup={raidGroup}
              calendar={calendar}
              eventKey={eventKey}
              onPick={setEventKey}
              includeMaybe={includeMaybe}
              onIncludeMaybe={setIncludeMaybe}
              selected={selectedEvent}
              result={eventResult}
              onLookUp={async (names) => {
                for (const n of names) await addCharacter(n);
              }}
            />

            <SectionTitle help="Who's in the groups below. Pick an event above to fill it with its sign-ups, or search: type part of a name and pick from the guild characters who logged in within the last 15 days. Anyone else can be looked up on Raider.IO by Name or Name-Realm. Alts linked in the officers' alt list count as one person.">Who's playing</SectionTitle>
            <PlayerSearch
              index={searchIndex}
              picked={picked}
              onPick={pick}
              onLookUp={addCharacter}
              note={
                guild?.characters.length
                  ? `Searching ${guild.characters.length} guild characters on in the last ${guild.activeDays ?? 15} days${guild.refreshing ? ' · updating…' : ''}`
                  : guild?.refreshing
                    ? 'Building the guild index (a few minutes the first time) -- searching the raid roster meanwhile.'
                    : 'Searching the raid roster.'
              }
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 }}>
              {available.map((m) => (
                <span
                  key={m.name}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px 5px 10px', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-sm)', background: 'var(--surface-raised)', fontSize: 'var(--text-body-s)' }}
                >
                  <img src={specIcon(m.roles[0].spec, m.class)} alt="" style={{ width: 16, height: 16, borderRadius: 2 }} />
                  {m.name}
                  <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{rolesLabel(m)}</span>
                  <button type="button" title={`Take ${m.name} out`} onClick={() => unpick(m.name)} style={{ background: 'none', border: 0, padding: '0 2px', cursor: 'pointer', color: 'var(--text-gold)', font: 'inherit' }}>
                    ×
                  </button>
                </span>
              ))}
              {available.length > 0 && (
                <button type="button" onClick={() => setPicked(new Set())} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text-muted)', font: 'inherit', fontSize: 'var(--text-micro)' }}>
                  Clear all ({available.length})
                </button>
              )}
            </div>

            <SectionTitle help="From the available raiders: who can fill each role in a key, what stops there being another group, and who you can't do without. Flex means they've played that role in keys this season, just not most often.">Role coverage</SectionTitle>
            {available.length === 0 ? (
              <div style={{ padding: 24, border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)', fontSize: 'var(--text-body-s)' }}>Pick an event or search for players above -- groups are built from whoever's playing.</div>
            ) : (
              <RoleRiskPanel risk={risk} />
            )}

            <SectionTitle help="Built from the available raiders. Under each group: every pair in it who has run keys together this season, and how many of those keys they timed.">Suggested groups</SectionTitle>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 14, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Officers per group
                <select style={selectStyle} value={maxOfficers === null ? 'any' : String(maxOfficers)} onChange={(e) => setMaxOfficers(e.target.value === 'any' ? null : Number(e.target.value))}>
                  <option value="any">No limit</option>
                  <option value="0">None (officers sit out)</option>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      At most {n}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                {officersPlaying} officer{officersPlaying === 1 ? '' : 's'} playing ({GUILD_RANKS.slice(0, OFFICER_RANK_MAX + 1).join(', ')})
                {maxOfficers !== null && officersLeftOut > 0 && (
                  <span style={{ color: 'var(--status-warning)' }}>
                    {' '}
                    -- {officersLeftOut} left out to keep {maxOfficers === 0 ? 'officers out' : `at most ${maxOfficers} per group`}
                  </span>
                )}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 14, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Group style
                <select style={selectStyle} value={groupStyle} onChange={(e) => setGroupStyle(e.target.value as GroupStyle)}>
                  {STYLE_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <span style={{ flexBasis: '100%', fontSize: 'var(--text-micro)', lineHeight: 1.5, marginBottom: 6 }}>{STYLE_CHOICES.find((c) => c.value === groupStyle)!.explain}</span>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                If a group isn't full
                <select style={selectStyle} value={leftovers} onChange={(e) => setLeftovers(e.target.value as Leftovers)}>
                  {LEFTOVER_CHOICES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <span style={{ flexBasis: '100%', fontSize: 'var(--text-micro)', lineHeight: 1.5 }}>{LEFTOVER_CHOICES.find((c) => c.value === leftovers)!.explain}</span>
            </div>
            {comps.length === 0 ? (
              <div style={{ padding: 24, border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)', fontSize: 'var(--text-body-s)' }}>
                {available.length === 0
                  ? 'Nobody picked yet.'
                  : 'Not enough players for a full group -- each one needs a tank, a healer and three DPS.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
                {comps.map((c, i) => (
                  <CompCard key={i} comp={c} index={i} />
                ))}
              </div>
            )}
            {bench.length > 0 && (
              <div style={{ marginTop: 12, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
                Not placed: {bench.map((m) => `${m.name} (${rolesLabel(m)})`).join(', ')}
              </div>
            )}

            <SectionTitle help="Narrows the two lists below. Period, key level and dungeon change which keys count, so each group's timed record is for the matching keys only. The suggested groups above always use the whole season.">Guild groups</SectionTitle>
            <GroupFilterBar members={members} filters={filters} onChange={setFilters} shown={shownGroups.length} />

            <Collapsible title={`Timing keys (${timing.length})`} help="Two or more raiders who were in the same key, grouped by exactly who was there. At least half their keys timed. Click a row for the keys.">
              <GroupList groups={timing} empty="No guild group matching these filters has timed at least half its keys." />
            </Collapsible>

            <Collapsible title={`Not timing keys (${notTiming.length})`} help="Same as above, but fewer than half of these groups' keys were timed. Click a row for the keys.">
              <GroupList groups={notTiming} empty="Every guild group matching these filters is timing at least half its keys." />
            </Collapsible>
          </>
        )}
      </div>
    </div>
  );
}
