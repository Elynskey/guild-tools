import { useId, useState } from 'react';
import { Icon } from '../../design-system/Icon';
import { Badge } from '../../design-system/Badge';
import { BossIcon } from '../../raid/BossIcon';
import { formatPullDuration, type BossGroup } from '../../raid/pullLogic';
import type { Pull, PullRaider } from '../../electron';

interface PullLogProps {
  groups: BossGroup[];
}

const DPS_EXPLAINER = 'Damage per second over the fight time this raider was alive -- time after a death is not counted against them, and a battle rez brings them back. This is the number the DPS check scores.';
const HPS_EXPLAINER = 'Healing per second over the fight time this raider was alive -- time after a death is not counted against them.';
const ACTIVE_EXPLAINER = 'The same total, but divided only by time actually spent dealing it. It also skips idle gaps while alive (movement, stuns), so it always reads higher -- and it is not what the DPS check scores.';

function formatMetric(raider: PullRaider): string {
  if (raider.value == null) return '—';
  if (raider.metric === 'survivalPercent') return `${Math.round(raider.value)}%ile`;
  return Math.round(raider.value).toLocaleString();
}

function metricLabel(raider: PullRaider): string {
  if (raider.metric === 'dps') return 'DPS';
  if (raider.metric === 'hps') return 'HPS';
  if (raider.metric === 'survivalPercent') return 'Surv';
  return '';
}

// Same tone hexes as Badge.tsx's gold/info tones -- a quick role glance in the dense throughput grid.
const ROLE_LETTER: Record<string, string> = { tank: 'T', healer: 'H', dps: 'D' };
const ROLE_COLOR: Record<string, string> = { tank: 'var(--gold-300)', healer: '#7fb0d8', dps: 'var(--text-faint)' };

function PullDetail({ pull, id }: { pull: Pull; id: string }) {
  return (
    <div id={id} style={{ background: 'var(--surface-raised)', borderTop: '1px solid var(--border-hairline)', boxShadow: 'var(--inset-well)', padding: '14px 20px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '4px 16px', marginBottom: pull.deaths.length || pull.mechanicMisses.length ? 12 : 0 }}>
        {pull.raiders.map((r) => (
          <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-body-s)' }}>
            <span style={{ color: 'var(--text-body)' }}>
              {r.role && (
                <span style={{ display: 'inline-block', width: 14, fontFamily: 'var(--font-mono)', fontSize: 'var(--text-micro)', color: ROLE_COLOR[r.role] }}>
                  {ROLE_LETTER[r.role]}
                </span>
              )}
              {r.name}
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
              <span title={r.metric === 'dps' ? DPS_EXPLAINER : r.metric === 'hps' ? HPS_EXPLAINER : undefined}>
                {formatMetric(r)} <span style={{ color: 'var(--text-faint)', fontSize: 'var(--text-micro)' }}>{metricLabel(r)}</span>
              </span>
              {r.activeValue != null && r.value != null && (
                <span title={ACTIVE_EXPLAINER} style={{ marginLeft: 8, color: 'var(--text-faint)', fontSize: 'var(--text-micro)' }}>
                  {Math.round(r.activeValue).toLocaleString()} active
                </span>
              )}
            </span>
          </div>
        ))}
      </div>

      {pull.deaths.length > 0 && (
        <div style={{ marginBottom: pull.mechanicMisses.length ? 8 : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
            <Icon name="skull" size={12} color="var(--text-danger)" />
            <span style={{ fontSize: 'var(--text-micro)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-danger)' }}>Deaths</span>
          </div>
          {pull.deaths.map((d, i) => (
            <div key={i} style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-body)' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-strong)' }}>{d.name}</span> — {d.ability}
            </div>
          ))}
        </div>
      )}

      {pull.mechanicMisses.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
            <Icon name="alert-triangle" size={12} color="var(--text-warning)" />
            <span style={{ fontSize: 'var(--text-micro)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-warning)' }}>
              Mechanics missed
            </span>
          </div>
          {pull.mechanicMisses.map((m, i) => (
            <div key={i} style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-body)', marginBottom: i < pull.mechanicMisses.length - 1 ? 6 : 0 }}>
              <span style={{ fontWeight: 600, color: 'var(--text-strong)' }}>{m.name}</span> — {m.ability}
              {m.what && <div style={{ color: 'var(--text-muted)' }}>{m.what}</div>}
              {m.fix && (
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Fix — </span>
                  <span style={{ color: 'var(--text-gold)' }}>{m.fix}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PullLog({ groups }: PullLogProps) {
  const [open, setOpen] = useState<number | null>(null);
  const baseId = useId();

  return (
    <div>
      <p style={{ margin: '0 0 20px', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', maxWidth: 640 }}>
        Every attempt on each boss below, in order — a red edge means it was a wipe, green means the kill. Select any pull for the full breakdown.
      </p>
      <div
        style={{
          margin: '0 0 20px',
          padding: '10px 14px',
          maxWidth: 640,
          border: '1px solid var(--border-hairline)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--surface-raised)',
          fontSize: 'var(--text-body-s)',
          lineHeight: 1.6,
          color: 'var(--text-muted)',
        }}
      >
        <div className="crd-eyebrow" style={{ marginBottom: 4 }}>
          Reading DPS / HPS
        </div>
        <div>
          <strong style={{ color: 'var(--text-body)' }}>DPS / HPS</strong> — per second of fight time the raider was <em>alive</em>. Time after a death doesn't count against them, and a battle rez
          brings them back. This is the number the DPS check scores, and it lines up with Warcraft Logs for anyone who lived.
        </div>
        <div>
          <strong style={{ color: 'var(--text-body)' }}>active</strong> — the same total per second of time actually spent dealing it. It also skips idle gaps while alive (movement, stuns), so it
          always reads higher. Handy for spotting downtime, but it isn't what's scored.
        </div>
      </div>
      {groups.map((group) => {
        const kills = group.pulls.filter((p) => p.kill).length;
        return (
          <div key={group.boss} style={{ marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
              <BossIcon boss={group.boss} size={26} />
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 'var(--text-title-m)', letterSpacing: '.05em', color: 'var(--text-strong)' }}>
                {group.boss}
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>
                {group.pulls.length} pull{group.pulls.length === 1 ? '' : 's'} · {kills} kill{kills === 1 ? '' : 's'}
              </span>
              <div style={{ flex: 1, height: 1, background: 'var(--rule-gold)' }} />
            </div>

            <div className="crd-card" style={{ padding: 0, overflow: 'hidden' }}>
              {group.pulls.map((pull) => {
                const isOpen = open === pull.fightId;
                const detailId = `${baseId}-pull-${pull.fightId}`;
                return (
                  <div
                    key={pull.fightId}
                    style={{ borderLeft: `3px solid ${pull.kill ? 'var(--status-success)' : 'var(--status-danger)'}`, background: pull.kill ? 'rgba(95,158,74,.05)' : 'rgba(168,50,50,.05)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : pull.fightId)}
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? detailId : undefined}
                      className="crd-row-btn"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        padding: '10px 18px',
                        borderTop: '1px solid var(--border-hairline)',
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-faint)', width: 56 }}>
                        Pull {pull.pullNumber}
                      </span>
                      <Badge tone={pull.kill ? 'success' : 'danger'} dot>
                        {pull.kill ? 'Kill' : 'Wipe'}
                      </Badge>
                      {!pull.kill && pull.bossPercentage != null && (
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>{pull.bossPercentage.toFixed(1)}% left</span>
                      )}
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>{formatPullDuration(pull.durationMs)}</span>
                      <span style={{ flex: 1 }} />
                      {pull.deaths.length > 0 && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-danger)' }}>
                          <Icon name="skull" size={12} />
                          {pull.deaths.length}
                        </span>
                      )}
                      {pull.mechanicMisses.length > 0 && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: 'var(--text-warning)' }}>
                          <Icon name="alert-triangle" size={12} />
                          {pull.mechanicMisses.length}
                        </span>
                      )}
                      <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={14} color="var(--text-faint)" />
                    </button>
                    {isOpen && <PullDetail pull={pull} id={detailId} />}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
