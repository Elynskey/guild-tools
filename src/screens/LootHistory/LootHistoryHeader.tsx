import { Link } from 'react-router-dom';
import { Crest } from '../../design-system/Crest';
import { Select } from '../../design-system/Select';
import { IconButton } from '../../design-system/IconButton';
import { RefreshButton } from '../shared/RefreshButton';
import { HelpTooltip } from '../../design-system/HelpTooltip';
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
    <header style={{ position: 'sticky', top: 0, zIndex: 6, backgroundColor: 'rgba(18,16,12,.92)', backdropFilter: 'var(--blur-panel)', borderBottom: '1px solid var(--border-soft)' }}>
      <div style={{ maxWidth: 1160, margin: '0 auto', padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* Crest repeats the title link for pointer users; hidden from keyboard and screen readers so the help button isn't nested in a link. */}
          <Link to="/" tabIndex={-1} aria-hidden="true" style={{ display: 'flex', borderBottom: 'none' }}>
            <Crest size={42} />
          </Link>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div className="crd-eyebrow">Casual Raid Days · The Scryers · est. 2010</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-display)', fontSize: 'var(--text-title-l)', fontWeight: 600, letterSpacing: '.06em', color: 'var(--text-strong)', lineHeight: 1.1 }}>
              <Link to="/" title="Back to Guild Tools" style={{ color: 'inherit', borderBottom: 'none' }}>
                Loot History
              </Link>
              <HelpTooltip text="Who won what on Need rolls, which boss it dropped from, and where it ended up if it got traded." />
            </div>
          </div>
        </div>
        <div style={{ flex: 1 }} />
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
      </div>
    </header>
  );
}
