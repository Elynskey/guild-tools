import { useState } from 'react';
import './RaiderStatus.css';
import { SiteHeader } from './SiteHeader';
import { StatusRibbon } from './StatusRibbon';
import { ControlBar } from './ControlBar';
import { RoleSection } from './RoleSection';
import { RosterTable } from './RosterTable';
import { LedgerTable } from './LedgerTable';
import { ScoreKey } from './ScoreKey';
import { EmptyState } from './EmptyState';
import { KillsStrip } from './KillsStrip';
import { RealmMismatchBanner } from './RealmMismatchBanner';
import { DpsCheckDialog } from './DpsCheckDialog';
import { LoadError } from '../shared/LoadError';
import { RefreshError } from '../shared/RefreshError';
import { Disclosure } from '../../design-system/Disclosure';
import { useRaiderStatus } from './useRaiderStatus';

export function RaiderStatus() {
  const rs = useRaiderStatus();
  const [showDpsCheckSettings, setShowDpsCheckSettings] = useState(false);

  const header = (
    <SiteHeader
      windowTabs={rs.windowTabs}
      windowValue={rs.window}
      setWindow={rs.setWindow}
      progressionFraction={rs.progressionFraction}
      nights={rs.nights}
      selectedNightCode={rs.selectedNightCode}
      setSelectedNightCode={rs.setSelectedNightCode}
    />
  );
  const shellStyle = { minHeight: '100vh', background: 'var(--surface-page)', fontFamily: 'var(--font-ui)', color: 'var(--text-body)', paddingBottom: 80 } as const;

  // Only a failed first load replaces the page. A failed refresh keeps the loaded roster
  // and shows RefreshError above it instead.
  if (rs.loadError && !rs.hasData) {
    return (
      <div style={shellStyle}>
        {header}
        <LoadError message={rs.loadError} detail={rs.loadErrorDetail} onRetry={rs.refresh} retrying={rs.refreshing} />
      </div>
    );
  }

  if (rs.loading) {
    return (
      <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>Loading roster…</div>
    );
  }

  return (
    <div style={shellStyle}>
      {header}

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: 32 }}>
        {rs.loadError && <RefreshError message="Couldn't refresh the roster." detail={rs.loadErrorDetail} onRetry={rs.refresh} retrying={rs.refreshing} />}
        <RealmMismatchBanner mismatches={rs.realmMismatches} />

        <StatusRibbon
          avgLine={rs.avgLine}
          freshness={rs.freshness}
          tiles={rs.tiles}
          toggleBand={rs.toggleBand}
          guildWell={rs.guildWell}
          guildStop={rs.guildStop}
          guildGate={rs.guildGate}
          onRefresh={rs.refresh}
          refreshing={rs.refreshing}
        />

        <ControlBar
          roleTabs={rs.roleTabs}
          roleValue={rs.role}
          setRole={rs.setRole}
          query={rs.query}
          setQuery={rs.setQuery}
          sortWorst={rs.sortWorst}
          setSortWorst={rs.setSortWorst}
          onOpenDpsCheckSettings={() => setShowDpsCheckSettings(true)}
        />

        {!rs.empty && (
          <>
            {/* Answer first: each role opens on score, band and deaths. Gear completion is one
                click down, under the same role, in the same order. */}
            <div style={{ marginBottom: 6 }} className="crd-eyebrow">
              Performance
            </div>
            <p style={{ margin: '0 0 16px', fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', maxWidth: 640 }}>
              Score, trend, and death rate, {rs.window === 'night' ? 'that raid night' : 'tier-to-date'}. Gear completion for each role is under its table.
            </p>
            <ScoreKey />
            {rs.groups.map((group) => {
              const lowGear = group.rows.filter((r) => r.gearCompletion < 80).length;
              return (
                <RoleSection key={group.key} group={group}>
                  <LedgerTable perfHeader={group.perfHeader} trendHeader={rs.trendHeader} rows={group.rows} toggleRow={rs.toggleRow} rioGateText={rs.rioGateText} ilvlGateText={rs.ilvlGateText} />
                  <div style={{ marginTop: 12 }}>
                    <Disclosure
                      label={`Gear (${group.rows.length})`}
                      summary={lowGear > 0 && <span style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-warning)' }}>{lowGear} below 80% gear</span>}
                    >
                      <RosterTable rows={group.rows} toggleGearRow={rs.toggleGearRow} />
                    </Disclosure>
                  </div>
                </RoleSection>
              );
            })}
          </>
        )}

        {rs.empty && <EmptyState />}

        <KillsStrip progressionFraction={rs.progressionFraction} />
      </div>

      {showDpsCheckSettings && (
        <DpsCheckDialog onClose={() => setShowDpsCheckSettings(false)} onSaved={rs.refresh} />
      )}
    </div>
  );
}
