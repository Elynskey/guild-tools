import { useId, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

interface DisclosureProps {
  /** The toggle's text, e.g. "Gear (8)". */
  label: ReactNode;
  /** Shown beside the toggle whether open or closed, e.g. a one-line status pill. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * A button that shows or hides a section below it (aria-expanded / aria-controls). The
 * section's content is only rendered while open, so a long table costs nothing collapsed.
 */
export function Disclosure({ label, summary, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  return (
    <div className="crd-disclosure">
      <div className="crd-disclosure__bar">
        <button type="button" className="crd-disclosure__toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
          <Icon name="chevron-right" size={14} className="crd-disclosure__chevron" />
          {label}
        </button>
        {summary}
      </div>
      <div id={panelId} hidden={!open} className="crd-disclosure__panel">
        {open && children}
      </div>
    </div>
  );
}
