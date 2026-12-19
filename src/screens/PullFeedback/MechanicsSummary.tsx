import { useId, useState } from 'react';
import { Icon } from '../../design-system/Icon';
import { BossIcon } from '../../raid/BossIcon';
import type { BossMechanics } from '../../raid/pullLogic';
import { groupOccurrencesByRaider } from '../../raid/pullLogic';

interface MechanicsSummaryProps {
  groups: BossMechanics[];
}

/** Who hit this mechanic, and on which pulls -- expanded on click. */
function MechanicDrilldown({ occurrences, id }: { occurrences: BossMechanics['mechanics'][number]['occurrences']; id: string }) {
  const byRaider = groupOccurrencesByRaider(occurrences);
  return (
    <div id={id} style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {byRaider.map((r) => (
        <div key={r.name} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 'var(--text-body-s)' }}>
          <span style={{ fontWeight: 600, color: 'var(--text-strong)', minWidth: 110 }}>{r.name}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {r.hits.map((h, i) => (
              <span
                key={i}
                title={h.kind === 'death' ? 'Died to this mechanic' : 'Took damage from it, survived'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 'var(--text-micro)',
                  color: h.kind === 'death' ? 'var(--text-danger)' : 'var(--text-muted)',
                }}
              >
                <Icon name={h.kind === 'death' ? 'skull' : 'alert-triangle'} size={11} />
                Pull {h.pullNumber}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** "Needs the most work" -- deaths and survived-but-missed mechanics combined, grouped by boss, worst first within each. */
export function MechanicsSummary({ groups }: MechanicsSummaryProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const baseId = useId();

  return (
    <div className="crd-card" style={{ padding: 0, overflow: 'hidden', marginBottom: 32 }}>
      <div style={{ padding: '16px 24px', background: 'var(--grad-header)', borderBottom: '1px solid var(--border-hairline)' }}>
        <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 6 }}>
          Needs the most work
        </div>
        <div style={{ fontSize: 'var(--text-body-s)', lineHeight: 1.5, color: 'var(--text-muted)', maxWidth: 640 }}>
          Worst first. A death weighs more than a near-miss — and only counts once a pull ends in a{' '}
          <b style={{ color: 'var(--text-body)' }}>kill</b>; a wipe's deaths are just how the attempt ended, not a sign nobody can dodge it.
        </div>
        <div style={{ display: 'flex', gap: 20, marginTop: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
            <Icon name="skull" size={13} color="var(--text-danger)" />
            Died to it — ended the pull
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 'var(--text-micro)', color: 'var(--text-muted)' }}>
            <Icon name="alert-triangle" size={13} color="var(--text-warning)" />
            Hit, survived — still worth fixing
          </span>
        </div>
      </div>
      {groups.length === 0 ? (
        <div style={{ padding: '24px 18px', textAlign: 'center', color: 'var(--status-success)', fontSize: 'var(--text-body-s)' }}>
          No missed mechanics this night.
        </div>
      ) : (
        groups.map((g, gi) => (
          <div key={g.boss}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 24px',
                background: 'var(--surface-sunken)',
                borderBottom: '1px solid var(--border-hairline)',
              }}
            >
              <BossIcon boss={g.boss} size={20} />
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, letterSpacing: '.04em', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)' }}>{g.boss}</span>
            </div>
            {g.mechanics.map((m, mi) => {
              const key = `${g.boss}::${m.ability}`;
              const expanded = expandedKey === key;
              const toggle = () => setExpandedKey(expanded ? null : key);
              const drillId = `${baseId}-${gi}-${mi}`;
              return (
                // The heading line is the keyboard-reachable disclosure button. A click anywhere
                // else on the card still toggles it for pointer users; clicks that start on a
                // button are left to that button.
                <div
                  key={m.ability}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a')) return;
                    toggle();
                  }}
                  style={{ padding: '16px 24px', borderBottom: '1px solid var(--border-hairline)', cursor: 'pointer' }}
                >
                  <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={expanded}
                    aria-controls={expanded ? drillId : undefined}
                    className="crd-row-btn"
                    style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, cursor: 'pointer', borderRadius: 'var(--radius-xs)' }}
                  >
                    <span style={{ fontFamily: 'var(--font-display)', fontWeight: 600, letterSpacing: '.03em', fontSize: 'var(--text-title-m)', color: 'var(--text-strong)' }}>
                      {m.ability}
                    </span>
                    <span style={{ flex: 1 }} />
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)', color: m.deathCount > 0 ? 'var(--text-danger)' : 'var(--text-warning)' }}>
                      {m.deathCount > 0 && `${m.deathCount} death${m.deathCount === 1 ? '' : 's'}`}
                      {m.deathCount > 0 && m.missCount > 0 && ' · '}
                      {m.missCount > 0 && `${m.missCount} missed`}
                    </span>
                    <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={13} color="var(--text-faint)" />
                  </button>
                  {(m.what || m.fix) && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 14 }}>
                      <div>
                        <div style={{ fontSize: 'var(--text-micro)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4 }}>
                          What's happening
                        </div>
                        <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-body)', lineHeight: 1.5 }}>{m.what}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 'var(--text-micro)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 4 }}>
                          How to fix it
                        </div>
                        <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-gold)', lineHeight: 1.5 }}>{m.fix}</div>
                      </div>
                    </div>
                  )}
                  {expanded ? (
                    <MechanicDrilldown occurrences={m.occurrences} id={drillId} />
                  ) : (
                    <div style={{ fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>
                      {m.raiders.map((r) => `${r.name}${r.count > 1 ? ` x${r.count}` : ''}`).join(', ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))
      )}
    </div>
  );
}
