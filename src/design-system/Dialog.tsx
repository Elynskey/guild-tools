import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { IconButton } from './IconButton';

/** Ported from _ds_bundle.js's Dialog.jsx. */

export interface DialogProps {
  open?: boolean;
  title?: ReactNode;
  eyebrow?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
  width?: number;
  className?: string;
}

/** Matches --dur-fast, the exit animation's length in components.css. */
const EXIT_MS = 140;

export function Dialog({ open = true, title, eyebrow, children, footer, onClose, width = 480, className = '' }: DialogProps) {
  // Escape, the scrim and the Close button play a short exit, then call onClose. A parent that
  // unmounts the dialog itself (after a save, say) still closes it at once.
  const [closing, setClosing] = useState(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
  }, []);

  const requestClose = useCallback(() => {
    if (!onClose || exitTimer.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    setClosing(true);
    exitTimer.current = setTimeout(() => {
      exitTimer.current = null;
      setClosing(false);
      onClose();
    }, EXIT_MS);
  }, [onClose]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, requestClose]);

  if (!open) return null;

  const stop = (e: MouseEvent<HTMLDivElement>) => e.stopPropagation();

  return (
    <div className="crd-scrim" role="presentation" data-closing={closing || undefined} onClick={onClose ? requestClose : undefined}>
      <div className={`crd-dialog ${className}`} role="dialog" aria-modal="true" style={{ maxWidth: width }} onClick={stop}>
        {(title || onClose) && (
          <div className="crd-dialog__head">
            <div>
              {eyebrow && <div className="crd-eyebrow">{eyebrow}</div>}
              <div className="crd-card__title">{title}</div>
            </div>
            {onClose && <IconButton icon="x" label="Close" size="sm" onClick={requestClose} />}
          </div>
        )}
        <div className="crd-dialog__body">{children}</div>
        {footer && <div className="crd-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
