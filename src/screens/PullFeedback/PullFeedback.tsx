import { useState } from 'react';
import { PullFeedbackHeader } from './PullFeedbackHeader';
import { MechanicsSummary } from './MechanicsSummary';
import { DeathMechanicsReport } from './DeathMechanicsReport';
import { PullLog } from './PullLog';
import { Tabs } from '../../design-system/Tabs';
import { SampleDataNotice } from '../../shared/SampleDataNotice';
import { Notice } from '../../design-system/Notice';
import { usePullFeedback } from './usePullFeedback';

type ViewTab = 'night' | 'tier';

export function PullFeedback() {
  const pf = usePullFeedback();
  const [tab, setTab] = useState<ViewTab>('night');

  if (pf.error && pf.nights.length === 0) {
    return (
      <div className="crd-page">
        <Notice kind="error" title="Couldn't load Pull feedback.">{pf.error} Reopen this page to try again.</Notice>
      </div>
    );
  }

  if (pf.loading) {
    return <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading raid night…</div>;
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 }}>
      <div className="crd-page">
      <PullFeedbackHeader nights={pf.nights} selectedCode={pf.selectedCode} onSelect={pf.selectNight} />
        {pf.sample && <SampleDataNotice />}
        {pf.error && <Notice kind="error" title="Something didn't load.">{pf.error}</Notice>}
        {pf.nights.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', border: '1px dashed var(--border-hairline)', borderRadius: 5, color: 'var(--text-muted)' }}>
            No raid nights logged for this tier yet.
          </div>
        ) : pf.error && pf.totalPulls === 0 && !pf.empty ? null : pf.empty ? (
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
            {tab === 'night' ? (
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
            ) : (
              <DeathMechanicsReport entries={pf.deathMechanics} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
