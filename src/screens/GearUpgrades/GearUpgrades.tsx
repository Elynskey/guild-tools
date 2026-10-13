import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, type BadgeTone } from '../../design-system/Badge';
import { Button } from '../../design-system/Button';
import { Checkbox } from '../../design-system/Checkbox';
import { HelpTooltip } from '../../design-system/HelpTooltip';
import { Notice } from '../../design-system/Notice';
import { Segmented } from '../../design-system/Segmented';
import { PageIntro } from '../../shared/PageIntro';
import { RefreshButton } from '../shared/RefreshButton';
import type { GearBoss, GearItem, GearReport, GearScenario, GearTimingStats, GearUpgradesSnapshot } from '../../electron';
import { ageLabel, formatDuration, formatGain, rowKind, statusReason, type RowKind } from './gearFormat';

type Available = Extract<GearUpgradesSnapshot, { available: true }>;

const KIND_TONE: Record<RowKind, BadgeTone> = { upgrade: 'success', 'no-upgrade': 'neutral', unknown: 'warning', unsupported: 'info', 'not-evaluated': 'neutral' };
const KIND_LABEL: Record<RowKind, string> = { upgrade: 'Upgrade', 'no-upgrade': 'No upgrade', unknown: 'Unknown', unsupported: 'Unsupported', 'not-evaluated': 'Not evaluated' };

function Stat({ label, value, sub, help }: { label: string; value: string; sub?: string; help?: string }) {
  return (
    <div className="crd-card" style={{ padding: '14px 18px' }}>
      <div className="crd-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {label}
        {help && <HelpTooltip text={help} />}
      </div>
      <div style={{ fontSize: 'var(--text-title-l)', color: 'var(--text-strong)', marginTop: 6 }}>{value}</div>
      {sub && <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-muted)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

function Card({ title, children, help }: { title: string; children: React.ReactNode; help?: string }) {
  return (
    <div className="crd-card" style={{ padding: '18px 24px', marginBottom: 20 }}>
      <div className="crd-eyebrow" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        {title}
        {help && <HelpTooltip text={help} />}
      </div>
      {children}
    </div>
  );
}

function CoverageStrip({ report }: { report: GearReport }) {
  const dps = report.evaluationStatus.dps;
  const healer = report.evaluationStatus.healer;
  const tank = report.evaluationStatus.tank;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 20 }}>
      <Stat label="Season logs" value={`${report.coverage.reportsIngested} of ${report.coverage.reportsListed}`} sub={`${report.coverage.reportsFailed.length} failed, ${report.coverage.duplicatePullsRemoved} duplicate pulls removed`} help={report.coverage.caveat} />
      <Stat label="Core roster" value={`${report.roster.counts.core}`} sub={`${report.roster.counts.occasional} occasional, ${report.roster.counts.former} former (not included)`} help={`Proposed from ${report.roster.proposedBy}. Review before trusting.`} />
      <Stat label="DPS evaluated" value={`${dps.completed} of ${dps.raiders}`} sub={dps.notCompleted?.length ? `${dps.notCompleted.length} unknown` : 'all completed'} />
      <Stat label="Healers evaluated" value={`${healer.completed} of ${healer.raiders}`} sub="not evaluated" help={healer.reason} />
      <Stat label="Tanks evaluated" value={`${tank.completed} of ${tank.raiders}`} sub="not evaluated" help={tank.reason} />
    </div>
  );
}

function ScenarioPanel({ raid, c }: { raid: string; c: { freshClear: GearScenario; holdLockout: GearScenario } }) {
  const col = (title: string, s: GearScenario, potentialOnly: boolean) => {
    const bests = Object.entries(s.bestSingleUpgradePerRaider).filter(([, v]) => v);
    return (
      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
        <div style={{ color: 'var(--text-strong)', marginBottom: 4 }}>
          {title} {potentialOnly && <Badge tone="warning">Potential only</Badge>}
        </div>
        <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', marginBottom: 8 }}>{s.basis}</div>
        <div style={{ fontSize: 'var(--text-body-s)' }}>
          Bosses: {s.bosses.length ? s.bosses.join(', ') : 'none'}
          <br />
          Items with a modeled DPS upgrade for at least one raider: <strong>{s.itemsWithMeaningfulDpsUpgrade}</strong>
          <br />
          DPS raiders with any upgrade: <strong>{s.dpsRaidersWithAnyUpgrade}</strong> of {s.dpsRaidersEvaluated} evaluated
          {s.dpsRaidersUnknown.length > 0 && <span style={{ color: 'var(--accent-ember)' }}> ({s.dpsRaidersUnknown.length} unknown: {s.dpsRaidersUnknown.join(', ')})</span>}
        </div>
        {s.healers && s.healers.evaluated > 0 && (
          <div style={{ marginTop: 8, fontSize: 'var(--text-body-s)' }}>
            <strong>Healers (modeled healing, QE Live):</strong> {s.healers.withAnyUpgrade} of {s.healers.evaluated} evaluated have an upgrade across {s.healers.itemsWithUpgrade} items.
            <span style={{ color: 'var(--text-faint)' }}> {s.healers.label}</span>
            {Object.entries(s.healers.bestSingleUpgradePerHealer).filter(([, v]) => v).map(([name, v]) => (
              <div key={name} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8, padding: '3px 0', borderTop: '1px solid var(--border-hairline)' }}>
                <span>{name}</span>
                <span>{v!.item} <span style={{ color: 'var(--text-faint)' }}>({v!.boss}, ilvl {v!.itemLevel})</span> <span style={{ fontFamily: 'var(--font-mono)' }}>{formatGain({ gain: v!.value, unit: v!.unit, metric: 'healer' })}</span></span>
              </div>
            ))}
          </div>
        )}
        {bests.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 'var(--text-body-s)' }}>Best single upgrade per raider (alternatives, not a total)</summary>
            <div style={{ marginTop: 6, fontSize: 'var(--text-body-s)' }}>
              {bests.sort((a, b) => b[1]!.gain - a[1]!.gain).map(([name, v]) => (
                <div key={name} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8, padding: '3px 0', borderTop: '1px solid var(--border-hairline)' }}>
                  <span>{name}</span>
                  <span>
                    {v!.item} <span style={{ color: 'var(--text-faint)' }}>({v!.boss}, ilvl {v!.itemLevel})</span>
                    {' '}
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{formatGain({ gain: v!.gain, gainPct: v!.gainPct })}</span>
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  };
  return (
    <Card title={raid} help="Evaluated separately from the other raid. Holding the lockout in one raid says nothing about the other.">
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
        {col('A. Fresh clear', c.freshClear, false)}
        {col('B. Hold the lockout', c.holdLockout, true)}
      </div>
    </Card>
  );
}

function ItemRow({ item }: { item: GearItem }) {
  const [open, setOpen] = useState(false);
  const counts = useMemo(() => {
    const c: Record<RowKind, number> = { upgrade: 0, 'no-upgrade': 0, unknown: 0, unsupported: 0, 'not-evaluated': 0 };
    for (const r of item.raiders) c[rowKind(r)] += 1;
    return c;
  }, [item]);
  const best = [...item.raiders].filter((r) => r.upgrade).sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0));
  return (
    <div style={{ borderTop: '1px solid var(--border-hairline)' }}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        style={{ all: 'unset', display: 'grid', gridTemplateColumns: 'minmax(180px, 1.2fr) 70px minmax(160px, 2fr) auto', gap: 12, alignItems: 'center', width: '100%', boxSizing: 'border-box', padding: '9px 4px', cursor: 'pointer' }}>
        <span>
          <span style={{ color: 'var(--text-strong)' }}>{item.name}</span>{' '}
          <span style={{ color: 'var(--text-faint)', fontSize: 'var(--text-micro)' }}>{item.slot}</span>{' '}
          {item.kind !== 'armor' && <Badge tone={item.kind === 'tier' ? 'prestige' : 'info'}>{item.kind === 'tier' ? 'Tier' : 'Weapon'}</Badge>}
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)' }} title="Assumed Heroic drop item level">{item.variant.itemLevel ?? '?'}</span>
        <span style={{ fontSize: 'var(--text-body-s)', color: best.length ? 'var(--accent-verdant)' : 'var(--text-faint)' }}>
          {best.length ? best.slice(0, 3).map((r) => `${r.raider} ${formatGain(r)}`).join(' · ') + (best.length > 3 ? ` · +${best.length - 3} more` : '') : 'No modeled upgrade'}
        </span>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {counts.unknown > 0 && <Badge tone="warning">{counts.unknown} unknown</Badge>}
          {counts.unsupported > 0 && <Badge tone="info">{counts.unsupported} unsupported</Badge>}
          {counts['not-evaluated'] > 0 && <Badge tone="neutral">{counts['not-evaluated']} healer/tank</Badge>}
        </span>
      </button>
      {open && (
        <div style={{ padding: '4px 4px 12px 16px', fontSize: 'var(--text-body-s)' }}>
          {item.raiders.map((r) => {
            const k = rowKind(r);
            return (
              <div key={r.raider} style={{ display: 'grid', gridTemplateColumns: '120px 130px 120px 1fr', gap: 10, padding: '3px 0', alignItems: 'center' }}>
                <span>{r.raider}</span>
                <span style={{ color: 'var(--text-muted)' }}>{r.spec} · {r.metric === 'dps' ? 'DPS' : r.metric}</span>
                <Badge tone={KIND_TONE[k]}>{KIND_LABEL[k]}</Badge>
                <span style={{ fontFamily: 'var(--font-mono)', color: k === 'upgrade' ? 'var(--accent-verdant)' : 'var(--text-muted)' }}>
                  {r.gain != null ? `${formatGain(r)}${r.gainError != null ? `  ±${r.gainError}` : ''}${r.slot ? `  in ${r.slot}` : ''}` : statusReason(r.status)}
                  {r.profileAgeDays != null && <span style={{ color: 'var(--text-faint)' }}>{`  · profile ${r.profileAgeDays}d old`}</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BossCard({ boss, onlyUpgrades }: { boss: GearBoss; onlyUpgrades: boolean }) {
  const items = onlyUpgrades ? boss.items.filter((i) => i.meaningfulDpsUpgradeFor.length > 0) : boss.items;
  const p = boss.progression;
  return (
    <details className="crd-card" style={{ padding: '12px 20px', marginBottom: 10 }}>
      <summary style={{ cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--text-strong)', fontSize: 'var(--text-title-s, 17px)' }}>{boss.boss}</span>
        <Badge tone={boss.killedByGuild ? 'success' : 'warning'} dot>{boss.killedByGuild ? 'Killed on Heroic' : 'Not killed yet'}</Badge>
        <span style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
          {p.kills} kills in {p.pulls} pulls{p.bestWipePercent != null && !boss.killedByGuild ? `, best wipe ${p.bestWipePercent}%` : ''}
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
          {boss.potential.itemsWithMeaningfulDpsUpgrade} of {boss.potential.itemsCount} items upgrade a raider
          {boss.potential.unknownDpsEvaluations > 0 && <> · {boss.potential.unknownDpsEvaluations} not modeled</>}
        </span>
      </summary>
      <div style={{ marginTop: 10 }}>
        {!boss.killedByGuild && <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--accent-ember)', marginBottom: 6 }}>Potential only: these items need a first kill. Pulls so far are history, not a kill probability.</div>}
        {items.length === 0 ? <div style={{ color: 'var(--text-faint)', fontSize: 'var(--text-body-s)' }}>No items to show with this filter.</div> : items.map((i) => <ItemRow key={`${i.itemId}`} item={i} />)}
      </div>
    </details>
  );
}

function TimingCard({ t, schedule }: { t: GearTimingStats; schedule: Available['schedule'] }) {
  const row = (label: string, v: { avgSeconds: number | null; medianSeconds: number | null; p90Seconds: number | null }, extra?: string) => (
    <div style={{ display: 'grid', gridTemplateColumns: '210px repeat(3, 110px) 1fr', gap: 10, padding: '5px 0', borderTop: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)' }}>
      <span>{label}</span>
      <span style={{ fontFamily: 'var(--font-mono)' }}>{formatDuration(v.avgSeconds)}</span>
      <span style={{ fontFamily: 'var(--font-mono)' }}>{formatDuration(v.medianSeconds)}</span>
      <span style={{ fontFamily: 'var(--font-mono)' }}>{formatDuration(v.p90Seconds)}</span>
      <span style={{ color: 'var(--text-muted)' }}>{extra}</span>
    </div>
  );
  return (
    <Card title="Refresh timing" help="Measured from every refresh this PC has run. Use it to pick how often to refresh.">
      <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', marginBottom: 8 }}>
        {t.successful} successful of {t.runs} runs. Scheduled daily at {schedule.daily}. {schedule.note}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '210px repeat(3, 110px) 1fr', gap: 10, fontSize: 'var(--text-micro)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.09em', paddingBottom: 4 }}>
        <span>Run type</span><span>Average</span><span>Median</span><span>90th pct</span><span />
      </div>
      {row('All runs', t.allRuns)}
      {row('Nothing changed (cached)', t.incremental, `${t.incremental.runs} runs`)}
      {row('Raiders re-simulated', t.resim, `${t.resim.runs} runs, about ${t.resim.avgCharactersSimulated?.toFixed(1) ?? 'no'} raiders each`)}
      {row('One raider simulated', { avgSeconds: t.perCharacterSim.avgSeconds, medianSeconds: t.perCharacterSim.medianSeconds, p90Seconds: t.perCharacterSim.p90Seconds }, `${t.perCharacterSim.samples} samples, slowest ${formatDuration(t.perCharacterSim.maxSeconds)}`)}
      <div style={{ marginTop: 10, fontSize: 'var(--text-body-s)', color: t.cadence.ready ? 'var(--text-body)' : 'var(--accent-ember)' }}>
        <strong>Cadence:</strong> {t.cadence.text}
      </div>
      {t.lastRun && (
        <div style={{ marginTop: 6, fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>
          Last run {ageLabel(t.lastRun.endedAt)} ({t.lastRun.trigger}, {t.lastRun.outcome}, {formatDuration(t.lastRun.totalMs / 1000)})
        </div>
      )}
    </Card>
  );
}

function HowItWorks() {
  return (
    <details className="crd-card" style={{ padding: '12px 20px', margin: '16px 0 0' }}>
      <summary style={{ cursor: 'pointer', color: 'var(--text-strong)' }}>How this works</summary>
      <div style={{ marginTop: 10, fontSize: 'var(--text-body-s)', lineHeight: 1.65 }}>
        <p style={{ margin: '0 0 8px' }}>
          The numbers come from SimulationCraft, a free open-source program that plays out a fight thousands of times on this PC. Raidbots runs the same engine. It is the same game version as the live client, and nothing is paid for or sent to a website.
        </p>
        <ol style={{ margin: '0 0 8px', paddingLeft: 20 }}>
          <li><strong>Read the character.</strong> Each raider&apos;s equipped items (exact item level, upgrade track, gems, enchants), race, spec and talent loadout come from the Blizzard Armory.</li>
          <li><strong>Simulate the baseline.</strong> A 5-minute single-target fight is simulated many times to get that raider&apos;s average DPS.</li>
          <li><strong>Swap in one drop.</strong> The Heroic item replaces the matching slot, keeping the raider&apos;s current enchant and gems, and the fight is simulated again. The difference is the modeled gain.</li>
          <li><strong>Judge it.</strong> It counts as an upgrade only if the gain is positive and more than twice the simulation&apos;s own margin of error. Anything smaller is noise.</li>
        </ol>
        <p style={{ margin: '0 0 4px' }}><strong>Read the numbers with care:</strong></p>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>Each gain is for that one item alone. Gains from different items cannot be added up, and one drop only goes to one person.</li>
          <li>It models single-target DPS, not the full fight, so it ranks gear value rather than predicting meter numbers.</li>
          <li>Heroic drop item levels per boss are an assumption that still needs checking in the in-game Encounter Journal.</li>
          <li>Only equipped gear is compared. Bags and owned items that are not worn are unknown.</li>
          <li>Healers and tanks are not simulated: SimulationCraft measures damage, and it has no reliable model of healing value or tank survival.</li>
          <li>Bosses we have not killed show potential only. They need a first kill before any of their loot is possible.</li>
        </ul>
      </div>
    </details>
  );
}

export function GearUpgrades() {
  const [snap, setSnap] = useState<GearUpgradesSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [raid, setRaid] = useState('all');
  const [killed, setKilled] = useState('all');
  const [onlyUpgrades, setOnlyUpgrades] = useState(false);

  const load = useCallback(async (action: 'get' | 'status' = 'get') => {
    if (!window.electronAPI) return;
    try {
      const r = await window.electronAPI.getGearUpgrades(action);
      if (!r) { setError('Gear upgrades are available in the Test build only.'); return; }
      setError(null);
      setSnap((prev) => (action === 'status' && prev && prev.available && r.available ? { ...r, report: prev.report } : r));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load('get'); }, [load]);

  const running = snap?.available ? snap.running : false;
  // While a refresh runs, check the status every 5 s; when it stops, reload the full report once.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => load('status'), 5000);
    return () => { clearInterval(t); load('get'); };
  }, [running, load]);

  async function start() {
    setStarting(true);
    try {
      const r = await window.electronAPI!.getGearUpgrades('start');
      if (r && 'started' in r && r.started === false) setError(r.reason ?? 'Could not start a refresh.');
      await load('status');
    } finally {
      setStarting(false);
    }
  }

  const report = snap?.available ? snap.report ?? null : null;
  const raids = useMemo(() => [...new Set((report?.bosses ?? []).map((b) => b.raid))], [report]);
  const bosses = useMemo(() => (report?.bosses ?? []).filter((b) => (raid === 'all' || b.raid === raid) && (killed === 'all' || (killed === 'killed') === b.killedByGuild)), [report, raid, killed]);

  const status = snap?.available ? snap.status : null;
  const stageIndex = status?.stage ? ['simc', 'ingest', 'sims', 'report'].indexOf(status.stage) + 1 : 0;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <div className="crd-page">
        <PageIntro
          title="Gear upgrades"
          description="Which bosses still offer a modeled upgrade to the current raid team, from a fresh clear versus the bosses we have not killed yet. Compared against equipped gear only."
          actions={
            <>
              <Button variant="secondary" iconLeft="refresh-cw" disabled={!snap?.available || running || starting} onClick={start}>
                {running ? 'Refreshing…' : 'Refresh now'}
              </Button>
              <RefreshButton onRefresh={() => load('get')} refreshing={loading} />
            </>
          }
        />
        {!window.electronAPI ? (
          <Notice kind="info" title="Desktop app only">The gear analysis needs the desktop app.</Notice>
        ) : error ? (
          <Notice kind="error" title="Could not load">{error}</Notice>
        ) : !snap ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
        ) : !snap.available ? (
          <Notice kind="info" title="Not available on this PC">{snap.reason}</Notice>
        ) : (
          <>
            <Notice kind="warn" title="Draft for validation">
              Modeled DPS only (SimulationCraft, single target, one item swapped at a time). Gains are alternatives, never added up. Healers and tanks are not evaluated, and an unknown is never shown as zero.
            </Notice>
            <HowItWorks />
            {report?.dataVersion && report.dataVersion.match === false && (
              <Notice kind="warn" title="Sim data is older than the game">
                SimulationCraft is on game build {report.dataVersion.simcWowBuild}; the live item data is {report.dataVersion.itemDataWowBuild}. Items it does not know yet (such as new raid loot) are marked unsupported, and anything changed in the patch may be modeled on old numbers. A newer SimulationCraft build is picked up automatically at the start of each refresh.
              </Notice>
            )}
            {running && status && (
              <Notice kind="info" title={`Refreshing: step ${stageIndex} of 4`}>
                {status.stages.find((s) => s.key === status.stage)?.label}. {status.lastLine}
              </Notice>
            )}
            {status?.state === 'failed' && !running && (
              <Notice kind="error" title="Last refresh failed">Stage {status.error?.stage}: {status.error?.detail?.slice(-200)}</Notice>
            )}
            {!report ? (
              <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)', marginTop: 16 }}>
                No report yet. Press Refresh now; the first full run takes a while.
              </div>
            ) : (
              <>
                <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', margin: '16px 0' }}>
                  Report built {ageLabel(report.generatedAt)} ({new Date(report.generatedAt).toLocaleString()}). Season starts {new Date(report.season.startIso).toLocaleDateString()}. Heroic drop item levels are an assumption, not confirmed in game.
                </div>
                <CoverageStrip report={report} />
                {Object.entries(report.comparison).map(([name, c]) => <ScenarioPanel key={name} raid={name} c={c} />)}

                <div className="crd-eyebrow" style={{ margin: '28px 0 10px' }}>Boss by boss</div>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 14 }}>
                  <Segmented label="Raid" options={[{ value: 'all', label: 'Both raids' }, ...raids.map((r) => ({ value: r, label: r.replace('The ', '') }))]} value={raid} onChange={setRaid} />
                  <Segmented label="Kill status" options={[{ value: 'all', label: 'All bosses' }, { value: 'killed', label: 'Killed' }, { value: 'open', label: 'Not killed' }]} value={killed} onChange={setKilled} />
                  <Checkbox label="Only items that upgrade someone" checked={onlyUpgrades} onChange={setOnlyUpgrades} />
                </div>
                {bosses.map((b) => <BossCard key={`${b.raid}-${b.boss}`} boss={b} onlyUpgrades={onlyUpgrades} />)}

                <div style={{ height: 24 }} />
                <Card title="Core roster and profiles" help="Compare against equipped gear from each raider's Armory at run time; the log snapshot only confirms the spec.">
                  {report.roster.core.map((r) => (
                    <div key={r.name} style={{ display: 'grid', gridTemplateColumns: '120px 190px 100px 1fr', gap: 10, padding: '4px 0', borderTop: '1px solid var(--border-hairline)', fontSize: 'var(--text-body-s)' }}>
                      <span>{r.name}</span>
                      <span style={{ color: 'var(--text-muted)' }}>{r.spec} {r.class}</span>
                      <Badge tone={r.evaluation.status === 'ok' ? 'success' : r.evaluation.status === 'not-evaluated' ? 'neutral' : 'warning'}>{r.evaluation.status === 'ok' ? 'Evaluated' : r.evaluation.status === 'not-evaluated' ? 'Not evaluated' : 'Unknown'}</Badge>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {r.evaluation.baselineDps ? `${r.evaluation.baselineDps.toLocaleString('en-US')} DPS baseline · ` : ''}attends {Math.round(r.recentShare * 100)}% of recent pulls{r.specShare && Object.keys(r.specShare).length > 1 ? ` · specs played: ${Object.entries(r.specShare).map(([s, v]) => `${s} ${Math.round(v * 100)}%`).join(', ')}` : ''}{r.evaluation.reason ? ` · ${r.evaluation.reason}` : ''}{r.profileSource?.kind === 'logs' ? ` · logged raid build (${r.profileSource.ageDays ?? '?'}d old)${r.profileSource.armorySpecNow && r.profileSource.armorySpecNow !== r.spec ? `; Armory now shows ${r.profileSource.armorySpecNow}` : ''}${r.profileSource.gearChangedSinceLog ? `; ${r.profileSource.gearChangedSinceLog} gear slots differ in the Armory now` : ''}` : ''}{r.profileSource?.kind === 'armory' ? ` · Armory build (${r.profileSource.fallbackReason})` : ''}</span>
                    </div>
                  ))}
                </Card>
                <Card title="Healers and tanks">
                  <div style={{ fontSize: 'var(--text-body-s)', lineHeight: 1.6 }}>
                    <p style={{ margin: '0 0 8px' }}><strong>Healers.</strong> {report.healerFeasibility.summary} {report.healerFeasibility.path}</p>
                    <p style={{ margin: 0 }}><strong>Tanks.</strong> {report.tankSurvivabilityFeasibility.conclusion} {report.tankSurvivabilityFeasibility.tested.result} {report.tankSurvivabilityFeasibility.whatLogsCanSay}</p>
                  </div>
                </Card>
                <Card title="Assumptions and limits">
                  <ul style={{ margin: 0, paddingLeft: 20, fontSize: 'var(--text-body-s)', lineHeight: 1.6 }}>
                    {[...report.assumptions, ...report.limitations].map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </Card>
              </>
            )}
            <TimingCard t={snap.timing} schedule={snap.schedule} />
          </>
        )}
      </div>
    </div>
  );
}
