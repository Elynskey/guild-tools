import { PageIntro } from '../../shared/PageIntro';
import { Select } from '../../design-system/Select';
import { IconButton } from '../../design-system/IconButton';
import { RefreshButton } from '../shared/RefreshButton';
import type { LootNight } from '../../raid/lootLogic';

interface LootHistoryHeaderProps {
  nights: LootNight[];
  selectedNightKey: string | null;
  onSelect: (key: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  /** Absent when there's nothing to delete yet, or the app isn't available (browser preview). */
  onDeleteNight?: () => void;
}

function formatNightLabel(startTime: number): string {
  return new Date(startTime * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function LootHistoryHeader({ nights, selectedNightKey, onSelect, onRefresh, refreshing, onDeleteNight }: LootHistoryHeaderProps) {
  return (
    <PageIntro
      title="Loot history"
      description="Who won what on Need rolls, which boss it dropped from, and where it ended up if it got traded."
      actions={
        <>
        {nights.length > 0 && (
          <Select
            label="Raid night"
            value={selectedNightKey ?? ''}
            onChange={(e) => onSelect(e.target.value)}
            options={nights.map((n) => ({ value: n.key, label: formatNightLabel(n.startTime) }))}
            style={{ minWidth: 200 }}
          />
        )}
        {onDeleteNight && (
          <IconButton icon="trash-2" label="Delete this raid night" framed onClick={onDeleteNight} />
        )}
        <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
        </>
      }
    />
  );
}
