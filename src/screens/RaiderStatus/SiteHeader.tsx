import { PageIntro } from '../../shared/PageIntro';
import { Tabs, type TabDef } from '../../design-system/Tabs';
import { Select } from '../../design-system/Select';
import { config } from '../../config';
import type { RaidNight } from '../../electron';

interface SiteHeaderProps {
  windowTabs: TabDef[];
  windowValue: string;
  setWindow: (v: string) => void;
  progressionFraction: string;
  nights: RaidNight[];
  selectedNightCode: string | null;
  setSelectedNightCode: (code: string) => void;
}

function formatNightLabel(date: string): string {
  return new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function SiteHeader({ windowTabs, windowValue, setWindow, progressionFraction, nights, selectedNightCode, setSelectedNightCode }: SiteHeaderProps) {
  return (
    <PageIntro
      title="Raider status"
      description="Per-raider performance banded Green/Yellow/Red/Ineligible for officer triage: gear and Raider.IO gates first, then a performance percentile within role and spec, with a death cap that can drop a band regardless of performance."
      actions={
        <>
          <img
            src={config.expansionLogo}
            alt="Midnight"
            style={{ height: 38, width: 'auto', objectFit: 'contain' }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
            <div className="crd-eyebrow">Current tier</div>
            <div style={{ fontSize: 'var(--text-body-s)', color: 'var(--text-body)' }}>
              {config.tier.name} · <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-gold)' }}>{progressionFraction}</span>{' '}
              {config.tier.progressionDifficulty}
            </div>
          </div>
          <Tabs tabs={windowTabs} value={windowValue} onChange={setWindow} />
          {windowValue === 'night' && nights.length > 0 && (
            <Select
              aria-label="Raid night"
              value={selectedNightCode ?? ''}
              onChange={(e) => setSelectedNightCode(e.target.value)}
              options={nights.map((n) => ({ value: n.code, label: formatNightLabel(n.date) }))}
            />
          )}
        </>
      }
    />
  );
}
