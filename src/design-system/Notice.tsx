import type { ReactNode } from 'react';

export interface NoticeProps {
  kind?: 'info' | 'warn' | 'error' | 'ok';
  /** A short lead-in, so the meaning never rests on the border colour alone ("Sample data", "Couldn't save"). */
  title: string;
  children?: ReactNode;
  /** An action to take right here, e.g. a "Try again" button. */
  action?: ReactNode;
}

/**
 * Saved / info / warning / error message, placed directly under a page's title. Errors announce
 * themselves to screen readers (role="alert"); everything else is a polite status.
 */
export function Notice({ kind = 'info', title, children, action }: NoticeProps) {
  return (
    <div className={`crd-notice crd-notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div className="crd-notice__body">
        <strong className="crd-notice__title">{title}</strong>
        {children && <span className="crd-notice__text"> {children}</span>}
      </div>
      {action}
    </div>
  );
}
