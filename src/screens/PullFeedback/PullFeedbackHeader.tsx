import { PageIntro } from '../../shared/PageIntro';
import { Select } from '../../design-system/Select';
import { IconButton } from '../../design-system/IconButton';
import type { RaidNight } from '../../electron';

interface PullFeedbackHeaderProps {
  nights: RaidNight[];
  selectedCode: string | null;
  onSelect: (code: string) => void;
}

function formatNightLabel(date: string): string {
  return new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function PullFeedbackHeader({ nights, selectedCode, onSelect }: PullFeedbackHeaderProps) {
  return (
    <PageIntro
      title="Pull feedback"
      description="Any past raid night, pull by pull: wipe or kill, deaths, and the mechanics that need the most work. Open a pull to see each raider's DPS/HPS; the big number is per second of fight time they were alive, 'active' is per second of time they were actually dealing it."
      actions={
        <>
        <Select
          label="Raid night"
          value={selectedCode ?? ''}
          onChange={(e) => onSelect(e.target.value)}
          options={nights.map((n) => ({ value: n.code, label: formatNightLabel(n.date) }))}
          style={{ minWidth: 200 }}
        />
        <IconButton
          icon="external-link"
          label="Open this report on Warcraft Logs"
          disabled={!selectedCode}
          onClick={() => selectedCode && window.electronAPI?.openWarcraftLogsReport(selectedCode)}
        />
        </>
      }
    />
  );
}
