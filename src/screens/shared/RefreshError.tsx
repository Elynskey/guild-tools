import { Button } from '../../design-system/Button';
import { Icon } from '../../design-system/Icon';

interface RefreshErrorProps {
  /** Plain sentence, e.g. "Couldn't refresh the roster." */
  message: string;
  detail?: string | null;
  onRetry: () => void;
  retrying: boolean;
}

/**
 * Shown above a screen's content when a refresh fails after data has already loaded.
 * The data stays on screen; this says it may be out of date and offers a retry. The page's
 * own freshness line still says when that data was pulled.
 * LoadError is for the first load, when there is nothing to show yet.
 */
export function RefreshError({ message, detail, onRetry, retrying }: RefreshErrorProps) {
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 'var(--space-3)',
        marginBottom: 20,
        padding: '10px 14px',
        background: 'var(--surface-raised)',
        border: '1px solid var(--border-iron)',
        borderLeft: '2px solid var(--status-danger)',
        borderRadius: 'var(--radius-sm)',
        fontSize: 'var(--text-body-s)',
      }}
    >
      <Icon name="triangle-alert" size={16} color="var(--text-danger)" style={{ marginTop: 2, flex: 'none' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: 'var(--text-strong)' }}>
          {message} The data below is from the last successful load.
        </div>
        {detail && (
          <details style={{ marginTop: 4, color: 'var(--text-muted)' }}>
            <summary style={{ cursor: 'pointer' }}>Error details</summary>
            <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)' }}>{detail}</pre>
          </details>
        )}
      </div>
      <Button variant="secondary" size="sm" iconLeft="rotate-cw" onClick={onRetry} disabled={retrying}>
        {retrying ? 'Trying again…' : 'Try again'}
      </Button>
    </div>
  );
}
