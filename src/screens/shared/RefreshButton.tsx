import { Icon } from '../../design-system/Icon';
import { Tooltip } from '../../design-system/Tooltip';

interface RefreshButtonProps {
  onRefresh: () => void;
  refreshing: boolean;
}

/**
 * The header's refresh control: the standard circular-arrows icon, 44px tap target,
 * spinning while a refresh is running (see .refresh-spinning in RaiderStatus.css).
 * Earlier versions showed the guild crest here; it read as a logo, not a button.
 */
export function RefreshButton({ onRefresh, refreshing }: RefreshButtonProps) {
  return (
    <Tooltip label="Refresh live data">
      <button
        type="button"
        aria-label="Refresh live data"
        disabled={refreshing}
        onClick={onRefresh}
        className={`crd-iconbtn crd-iconbtn--tap crd-iconbtn--framed${refreshing ? ' refresh-spinning' : ''}`}
      >
        <Icon name="refresh-cw" size={18} />
      </button>
    </Tooltip>
  );
}
