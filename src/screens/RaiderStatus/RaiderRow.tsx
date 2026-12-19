import { useId } from 'react';
import { Icon } from '../../design-system/Icon';
import { Badge } from '../../design-system/Badge';
import { ordinal, DEATH_RATE_RED_SIGMA, DEATH_RATE_YELLOW_SIGMA } from '../../scoring/scoring';
import type { DisplayRaider } from './useRaiderStatus';
import { BADGE_TONE, ROW_COLOR } from './bandVisuals';
import { LEDGER_GRID_TEMPLATE, LEDGER_MIN_WIDTH } from './LedgerTable';
import { RaiderDetailPanel } from './RaiderDetailPanel';

interface RaiderRowProps {
  raider: DisplayRaider;
  onToggle: () => void;
  rioGateText: string;
  ilvlGateText: string;
}

export function RaiderRow({ raider: r, onToggle, rioGateText, ilvlGateText }: RaiderRowProps) {
  const dps = r.role === 'dps';
  const night = r.window === 'night';
  const color = ROW_COLOR[r.band];

  // dps: perf/trend are %-of-the-guild's-minimum-DPS. healer/tank: percentile within role.
  const perfValue = dps ? `${r.perf}%` : ordinal(r.perf);
  const perfW = `${r.scoreParts.perfScore}%`;
  const trendValue = dps
    ? night
      ? `${r.nightParse}%`
      : r.parseTrend > 0
        ? `+${r.parseTrend}`
        : `${r.parseTrend}`
    : night
      ? ordinal(r.nightParse)
      : r.parseTrend > 0
        ? `+${r.parseTrend}`
        : `${r.parseTrend}`;
  const trendColor = (dps ? (night ? r.nightParse >= 100 : r.parseTrend >= 0) : night ? r.nightParse >= 50 : r.parseTrend >= 0) ? 'var(--status-success)' : 'var(--text-warning)';
  const deathColor =
    r.deathRateZ > DEATH_RATE_RED_SIGMA ? 'var(--text-danger)' : r.deathRateZ > DEATH_RATE_YELLOW_SIGMA ? 'var(--text-warning)' : 'var(--text-faint)';
  const deathPct = Math.round(r.deathRate * 100);
  const deathAvgPct = Math.round(r.deathRateAvg * 100);
  const capTitle = r.deathCapped
    ? `Death cap: band held at ${r.deathCapNote.replace('Band held at ', '')} -- ${r.deathsInWindow} on ${r.pullsInWindow} pulls (${deathPct}%, guild average ${deathAvgPct}%)`
    : r.pullsInWindow > 0
      ? `${r.deathsInWindow} deaths on ${r.pullsInWindow} pulls (${deathPct}%, guild average ${deathAvgPct}%)`
      : '';
  const scoreText = r.scored ? `${r.score}` : '—';
  const dim = r.band === 'ineligible' ? 0.72 : 1;
  // Score number is text: Red and Yellow use the text-safe crimson and ember, the spine and bar keep the fill colour.
  const scoreColor = r.band === 'red' ? 'var(--text-danger)' : r.band === 'yellow' ? 'var(--text-warning)' : color;
  const panelId = useId();

  return (
    <div style={{ borderTop: '1px solid var(--border-hairline)' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={r.expanded}
        aria-controls={r.expanded ? panelId : undefined}
        className="raider-row crd-row-btn"
        style={{
          display: 'grid',
          gridTemplateColumns: LEDGER_GRID_TEMPLATE,
          gap: 12,
          alignItems: 'center',
          padding: '0 18px 0 0',
          minWidth: LEDGER_MIN_WIDTH,
          cursor: 'pointer',
          opacity: dim,
          transition: 'background-color var(--dur-fast) var(--ease-standard)',
        }}
      >
        <span style={{ alignSelf: 'stretch', background: color }} />
        <span style={{ padding: '9px 0', minWidth: 0, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-s)', fontWeight: 600, letterSpacing: '.04em', color: 'var(--text-strong)' }}>
          {r.name}
        </span>
        <span>
          <span style={{ display: 'block', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-body)' }}>{perfValue}</span>
          <span style={{ display: 'block', marginTop: 4, height: 3, background: 'var(--surface-sunken)', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', background: color, width: perfW }} />
          </span>
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: trendColor }}>{trendValue}</span>
        <span title={capTitle} style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: deathColor }}>
          {r.deathsInWindow > 0 && <Icon name="skull" size={14} />}
          <span>{r.deathsInWindow}</span>
        </span>
        <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-title-l)', color: scoreColor }}>{scoreText}</span>
        <span>
          <Badge tone={BADGE_TONE[r.band]} dot>
            {r.bandLabel}
          </Badge>
        </span>
      </button>

      {r.expanded && (
        <div id={panelId}>
          <RaiderDetailPanel raider={r} rioGateText={rioGateText} ilvlGateText={ilvlGateText} />
        </div>
      )}
    </div>
  );
}
