import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Select } from '../../design-system/Select';
import { Input } from '../../design-system/Input';
import { Badge } from '../../design-system/Badge';
import { Button } from '../../design-system/Button';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { RefreshButton } from '../shared/RefreshButton';
import type { GuildRosterAdmin, GuildRosterMember } from '../../electron';

type Filter = 'current' | 'visible' | 'hidden' | 'unresolved' | 'retained' | 'left' | 'all';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'current', label: 'Everyone in the guild' },
  { value: 'visible', label: 'Visible in the app' },
  { value: 'hidden', label: 'Hidden alts' },
  { value: 'unresolved', label: 'Unresolved (no profile)' },
  { value: 'retained', label: 'Retained' },
  { value: 'left', label: 'Left the guild' },
  { value: 'all', label: 'Everyone ever seen' },
];

const DAY = 24 * 60 * 60 * 1000;

function matches(m: GuildRosterMember, f: Filter): boolean {
  if (f === 'all') return true;
  if (f === 'left') return !m.inGuild;
  if (!m.inGuild) return false;
  if (f === 'visible') return !m.hidden;
  if (f === 'hidden') return m.hidden;
  if (f === 'unresolved') return m.unresolved;
  if (f === 'retained') return m.status === 'retained';
  return true;
}

function ago(at: number | null | undefined): string {
  if (!at) return 'unknown';
  const days = Math.floor((Date.now() - at) / DAY);
  if (days < 1) return 'today';
  if (days < 60) return `${days}d ago`;
  if (days < 730) return `${Math.round(days / 30)}mo ago`;
  return `${Math.round(days / 365)}y ago`;
}

function Stat({ label, value, help }: { label: string; value: number; help: string }) {
  return (
    <div className="crd-card" style={{ padding: '14px 18px' }}>
      <div className="crd-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {label}
        <HelpTooltip text={help} />
      </div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', color: 'var(--text-strong)', marginTop: 6 }}>{value}</div>
    </div>
  );
}

function RankMapEditor({ rankMap, counts, onSaved }: { rankMap: Record<string, string>; counts: Record<string, number>; onSaved: (map: Record<string, string>) => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>(rankMap);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDrafts(rankMap), [rankMap]);

  // WoW guilds have at most 10 ranks, numbered 0-9.
  const freeRanks = Array.from({ length: 10 }, (_, i) => i).filter((i) => rankMap[i] === undefined);
  const [newRank, setNewRank] = useState<number>(freeRanks[0] ?? 0);
  const [newName, setNewName] = useState('');
  useEffect(() => {
    if (!freeRanks.includes(newRank) && freeRanks.length) setNewRank(freeRanks[0]);
  }, [freeRanks, newRank]);

  async function save(rank: string) {
    setError(null);
    const r = await window.electronAPI!.setRankName(Number(rank), drafts[rank] ?? '');
    if (r.ok && r.rankMap) onSaved(r.rankMap);
    else setError(r.error ?? 'Could not save.');
  }

  async function addRank() {
    setError(null);
    const r = await window.electronAPI!.setRankName(newRank, newName);
    if (r.ok && r.rankMap) {
      setNewName('');
      onSaved(r.rankMap);
    } else setError(r.error ?? 'Could not add the rank.');
  }

  return (
    <div className="crd-card" style={{ padding: '18px 24px' }}>
      <div className="crd-eyebrow" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
        Rank names
        <HelpTooltip text="Blizzard only gives each member's rank number. Name them here (or from an addon export later). Rank 0 is the guild leader's rank. A guild can have up to 10 ranks (0-9); add one below if the guild creates a new rank." />
      </div>
      {Object.keys(drafts)
        .sort((a, b) => Number(a) - Number(b))
        .map((rank) => (
          <div key={rank} style={{ display: 'grid', gridTemplateColumns: '28px 1fr 60px auto', gap: 10, alignItems: 'center', padding: '5px 0' }}>
            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>{rank}</span>
            <Input value={drafts[rank] ?? ''} maxLength={40} onChange={(e) => setDrafts({ ...drafts, [rank]: e.target.value })} />
            <span style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)', textAlign: 'right' }}>{counts[rank] ?? 0}</span>
            <Button size="sm" variant="secondary" disabled={drafts[rank] === rankMap[rank] || !drafts[rank]?.trim()} onClick={() => save(rank)}>
              Save
            </Button>
          </div>
        ))}
      {freeRanks.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr auto', gap: 10, alignItems: 'center', paddingTop: 12, marginTop: 8, borderTop: '1px solid var(--border-hairline)' }}>
          <Select value={String(newRank)} onChange={(e) => setNewRank(Number(e.target.value))} options={freeRanks.map((r) => ({ value: String(r), label: String(r) }))} />
          <Input placeholder="New rank name" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} />
          <Button size="sm" variant="secondary" disabled={!newName.trim()} onClick={addRank}>
            Add
          </Button>
        </div>
      )}
      {error && <div style={{ color: 'var(--status-danger)', fontSize: 'var(--text-body-s)', marginTop: 8 }}>{error}</div>}
    </div>
  );
}

export function GuildRoster() {
  const [data, setData] = useState<GuildRosterAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('current');
  const [search, setSearch] = useState('');
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!window.electronAPI) return;
    setLoading(true);
    setError(null);
    try {
      setData(await window.electronAPI.getGuildRoster());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // While a scan runs, check back every 10 s.
  const scanning = !!data?.scan && !data.scan.finishedAt;
  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(refresh, 10_000);
    return () => clearInterval(t);
  }, [scanning, refresh]);

  async function importFromAddon() {
    setScanMessage('Importing the addon export…');
    const r = await window.electronAPI!.importRosterFromAddon();
    if (!r.ok || !r.result) {
      setScanMessage(r.error ?? 'Could not import.');
      return;
    }
    const x = r.result;
    setScanMessage(
      `Imported the export from ${new Date(x.exportedAt).toLocaleString()} by ${x.exportedBy}: the game listed ${x.gameMemberCount} members, ${x.matched} matched the Blizzard roster, ` +
        `${x.unmatched.length} not in the last scan, ${x.notInExport} in the Blizzard roster but not in the export.`,
    );
    refresh();
  }

  async function startScan() {
    setScanMessage(null);
    const r = await window.electronAPI!.startGuildRosterScan();
    setScanMessage(r.ok ? 'Scan started. This page updates while it runs (about a minute).' : (r.error ?? 'Could not start a scan.'));
    setTimeout(refresh, 2000);
  }

  const rankCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of data?.members ?? []) if (m.inGuild && m.rank !== null) c[m.rank] = (c[m.rank] ?? 0) + 1;
    return c;
  }, [data]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.members ?? [])
      .filter((m) => matches(m, filter))
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.realm.includes(q))
      .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || (b.lastActivity?.at ?? 0) - (a.lastActivity?.at ?? 0) || a.name.localeCompare(b.name));
  }, [data, filter, search]);

  const snap = data?.snapshots[data.snapshots.length - 1];

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 6, backgroundColor: 'rgba(18,16,12,.92)', backdropFilter: 'var(--blur-panel)', borderBottom: '1px solid var(--border-soft)' }}>
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', borderBottom: 'none' }} title="Back to Guild Tools">
            <Crest size={42} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.06em', color: 'var(--text-strong)', lineHeight: 1.1 }}>
                Guild Roster
                <HelpTooltip text="Everyone Blizzard lists in the guild, including alts that are hidden everywhere else. Mains are never hidden, however long since they logged in. Only alts inactive past the window (or with no known activity) are hidden." />
              </div>
            </div>
          </Link>
          <div style={{ flex: 1 }} />
          <Button variant="secondary" iconLeft="download" onClick={importFromAddon} title="Imports what /gtloottest roster saved (after a /reload)">
            Import from addon
          </Button>
          <Button variant="secondary" iconLeft="radar" disabled={scanning} onClick={startScan}>
            {scanning ? `Scanning… ${data?.scan ? data.scan.total - data.scan.pending.length - data.scan.cached : 0}/${data?.scan ? data.scan.total - data.scan.cached : 0}` : 'Scan now'}
          </Button>
          <RefreshButton onRefresh={refresh} refreshing={loading} />
        </div>
      </header>

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        {!window.electronAPI ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>The guild roster requires the desktop app.</div>
        ) : error ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--status-danger)' }}>{error}</div>
        ) : !data || data.snapshots.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>{loading ? 'Loading…' : 'No roster scan yet. Press Scan now.'}</div>
        ) : (
          <>
            {scanMessage && <div style={{ marginBottom: 16, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>{scanMessage}</div>}
            <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', marginBottom: 16 }}>
              Snapshot #{snap?.id} taken {snap ? new Date(snap.takenAt).toLocaleString() : ''}
              {data.snapshots[0]?.label === 'baseline' && <> · baseline {new Date(data.snapshots[0].takenAt).toLocaleDateString()} (first-seen dates from it mean “on or before”)</>}
              {data.scan && <> · last scan: {data.scan.scanned} profiles read, {data.scan.cached} cached, {data.scan.errors.length} errors</>}
              {' · '}
              {data.lastImport ? (
                <>
                  addon export from {new Date(data.lastImport.exportedAt).toLocaleString()} by {data.lastImport.exportedBy} ({ago(data.lastImport.exportedAt)}, {data.lastImport.matched} matched)
                </>
              ) : (
                'no addon export imported yet'
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12, marginBottom: 20 }}>
              <Stat label="Total" value={data.counts.total} help="Everyone in the guild right now." />
              <Stat label="Visible" value={data.counts.visible} help="Shown in the app's views. Everyone except hidden alts." />
              <Stat label="Hidden alts" value={data.counts.hiddenAlts} help={`Alts with no activity in ${data.activeWindowDays} days, or none known. Still stored and still in snapshots.`} />
              <Stat label="Retained" value={data.counts.retained} help="Visible, but never flagged inactive or held to attendance or readiness." />
              <Stat label="Unresolved" value={data.counts.unresolved} help="Blizzard has no profile for them (long dormant or transferred) and there's no addon estimate. Not an error; they stay on the roster." />
              <Stat label="Left" value={data.counts.left} help="Seen in an earlier scan, not in the latest. Kept, never deleted." />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 20, marginBottom: 20, alignItems: 'start' }}>
              <RankMapEditor rankMap={data.rankMap} counts={rankCounts} onSaved={(rankMap) => setData({ ...data, rankMap, members: data.members.map((m) => ({ ...m, rankName: m.rank === null ? null : (rankMap[m.rank] ?? m.rankName) })) })} />
              <div className="crd-card" style={{ padding: '18px 24px' }}>
                <div className="crd-eyebrow" style={{ marginBottom: 14 }}>Roster changes</div>
                {data.events.length === 0 ? (
                  <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-faint)' }}>No changes yet. Joins, leaves and rank changes show up from the second scan on.</div>
                ) : (
                  <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {[...data.events].reverse().map((e, i) => (
                      <div key={i} style={{ display: 'grid', gridTemplateColumns: '150px 100px 1fr', gap: 10, padding: '6px 0', borderTop: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>{new Date(e.at).toLocaleString()}</span>
                        <Badge tone={e.type === 'join' ? 'success' : e.type === 'leave' ? 'danger' : 'info'}>{e.type.replace('_', ' ')}</Badge>
                        <span>
                          {e.name}-{e.realm}
                          {e.type === 'rank_change' && <span style={{ color: 'var(--text-muted)' }}> · {data.rankMap[String(e.fromRank)] ?? e.fromRank} → {data.rankMap[String(e.toRank)] ?? e.toRank}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="crd-card" style={{ padding: '18px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                <div className="crd-eyebrow" style={{ marginRight: 'auto' }}>
                  Members · {rows.length}
                </div>
                <Input placeholder="Search name or realm" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 220 }} />
                <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} options={FILTERS} style={{ minWidth: 220 }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 44px 1.2fr 50px 100px 1.2fr 1fr', gap: 10, padding: '6px 0', fontSize: 'var(--text-micro)', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.06em' }}>
                <span>Character</span>
                <span>Rank</span>
                <span>Lvl</span>
                <span>Class · spec</span>
                <span>iLvl</span>
                <span>Last active</span>
                <span>Public note</span>
                <span>Flags</span>
              </div>
              <div style={{ maxHeight: 640, overflowY: 'auto' }}>
                {rows.slice(0, 1200).map((m) => (
                  <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 44px 1.2fr 50px 100px 1.2fr 1fr', gap: 10, alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)', opacity: m.hidden || !m.inGuild ? 0.55 : 1 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${m.name}-${m.realm}`}>
                      <span style={{ color: 'var(--text-strong)', fontWeight: 600 }}>{m.name}</span>
                      <span style={{ color: 'var(--text-faint)' }}> {m.realm}</span>
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>{m.rankName ?? '—'}</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{m.level ?? '—'}</span>
                    <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[m.class, m.activeSpec].filter(Boolean).join(' · ') || '—'}</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{m.itemLevel ?? '—'}</span>
                    <span style={{ color: m.inactive ? 'var(--text-faint)' : 'var(--text-body)' }} title={m.lastActivity ? `${new Date(m.lastActivity.at).toLocaleString()}${m.lastActivity.approximate ? ' (approximate, from the addon)' : ''}` : 'No activity known'}>
                      {m.lastActivity?.approximate ? '~' : ''}
                      {ago(m.lastActivity?.at)}
                    </span>
                    <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.publicNote ?? ''}>
                      {m.publicNote || '—'}
                    </span>
                    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {m.isAlt && <Badge tone="info">alt</Badge>}
                      {m.hidden && <Badge tone="neutral">hidden</Badge>}
                      {m.status === 'retained' && <Badge tone="prestige">retained</Badge>}
                      {m.unresolved && <Badge tone="warning">unresolved</Badge>}
                      {!m.inGuild && <Badge tone="danger">left</Badge>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
