import { Button } from '../../design-system/Button';

interface LoadErrorProps {
  /** Plain sentence for the officer, e.g. "Couldn't load the roster." */
  message: string;
  /** The underlying error text, kept out of the way in a collapsed details block. */
  detail?: string | null;
  onRetry: () => void;
  retrying: boolean;
}

/** Shown inside a screen's normal shell when its data can't be fetched, so the header and
 * navigation stay put and the officer can try again without leaving the page. */
export function LoadError({ message, detail, onRetry, retrying }: LoadErrorProps) {
  return (
    <div style={{ padding: '48px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center' }}>
      <p role="alert" style={{ margin: 0, fontSize: 'var(--text-body-m)', color: 'var(--text-danger)' }}>{message}</p>
      <Button variant="secondary" iconLeft="rotate-cw" onClick={onRetry} disabled={retrying}>
        {retrying ? 'Trying again…' : 'Try again'}
      </Button>
      {detail && (
        <details style={{ maxWidth: 560, fontSize: 'var(--text-body-s)', color: 'var(--text-muted)', textAlign: 'left' }}>
          <summary style={{ cursor: 'pointer', textAlign: 'center' }}>Error details</summary>
          <pre style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-body-s)' }}>{detail}</pre>
        </details>
      )}
    </div>
  );
}
