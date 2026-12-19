import { useState } from 'react';
import { PullFeedbackHeader } from './PullFeedbackHeader';
import { MechanicsSummary } from './MechanicsSummary';
import { DeathMechanicsReport } from './DeathMechanicsReport';
import { PullLog } from './PullLog';
import { Tabs } from '../../design-system/Tabs';
import { usePullFeedback } from './usePullFeedback';
import { LoadError } from '../shared/LoadError';

type ViewTab = 'night' | 'tier';

export function PullFeedback() {
  const pf = usePullFeedback();
  const [tab, setTab] = useState<ViewTab>('night');

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <PullFeedbackHeader nights={pf.nights} selectedCode={pf.selectedCode} onSelect={pf.selectNight} />

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        {pf.nightsError ? (
          <LoadError message={pf.nightsError.message} detail={pf.nightsError.detail} onRetry={pf.reloadNights} retrying={pf.loadingNights} />
        ) : pf.loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading raid night…</div>
        ) : pf.nights.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            No raid nights logged for this tier yet.
          </div>
        ) : pf.empty ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            No pulls found in this report.
          </div>
        ) : (
          <>
            <Tabs
              tabs={[
                { value: 'night', label: 'This Raid Night' },
                { value: 'tier', label: 'This Tier' },
              ]}
              value={tab}
              onChange={(v) => setTab(v as ViewTab)}
              style={{ marginBottom: 20 }}
            />
            {tab === 'night' && pf.pullsError ? (
              // The tier tab doesn't depend on this night, so the failure only replaces this tab.
              <LoadError message={pf.pullsError.message} detail={pf.pullsError.detail} onRetry={pf.retryPulls} retrying={pf.refreshing} />
            ) : tab === 'night' ? (
              <>
                <p style={{ margin: '0 0 22px', maxWidth: 720, fontSize: 'var(--text-body-m)', lineHeight: 1.6, color: 'var(--text-body)' }}>
                  Every attempt from this raid night, wipe or kill — and what's worth practicing before the next one.{' '}
                  <span style={{ color: 'var(--text-muted)' }}>Ranked below by what's actually costing us pulls, then broken down attempt by attempt underneath.</span>
                </p>
                <div className="crd-eyebrow" style={{ color: 'var(--text-gold)', marginBottom: 20 }}>
                  {pf.totalPulls} pull{pf.totalPulls === 1 ? '' : 's'} · {pf.kills} kill{pf.kills === 1 ? '' : 's'}
                  {pf.refreshing && ' · loading…'}
                </div>
                <MechanicsSummary groups={pf.mechanicsNeedingWork} />
                <PullLog groups={pf.bossGroups} />
              </>
            ) : pf.rosterError ? (
              <LoadError message={pf.rosterError.message} detail={pf.rosterError.detail} onRetry={pf.reloadRoster} retrying={pf.loadingRoster} />
            ) : (
              <DeathMechanicsReport entries={pf.deathMechanics} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
