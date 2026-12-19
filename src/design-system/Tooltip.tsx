import { cloneElement, isValidElement, useId, useState, type KeyboardEvent, type ReactNode } from 'react';

/** Ported from _ds_bundle.js's Tooltip.jsx. */

export interface TooltipProps {
  label: ReactNode;
  placement?: 'top' | 'bottom' | 'right';
  /** The trigger. Pass one focusable element (a <button>) so keyboard users can open the
   * tooltip too; it gets aria-describedby pointing at the tooltip text. */
  children?: ReactNode;
  className?: string;
  /** .crd-tip is nowrap by design for short labels ("Refresh live data") — set this for
   * longer, sentence-length explanations instead of letting them stretch edge-to-edge. */
  wrap?: boolean;
}

type DescribableProps = { 'aria-describedby'?: string; 'aria-label'?: string };

export function Tooltip({ label, placement = 'top', children, className = '', wrap = false }: TooltipProps) {
  // Hover and focus are tracked apart so moving the pointer away doesn't close a tooltip
  // that keyboard focus is still holding open (and the other way round). Escape dismisses
  // until the next hover or focus.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const open = (hovered || focused) && !dismissed;
  const tipId = useId();

  // Link the trigger to the tooltip so screen readers announce it on focus. Skipped when the
  // trigger's own aria-label already says the same thing, so it isn't read twice.
  const trigger =
    isValidElement<DescribableProps>(children) && children.props['aria-label'] !== label
      ? cloneElement(children, { 'aria-describedby': tipId })
      : children;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation(); // close the tooltip only, not a dialog it sits in
      e.preventDefault(); // Dialog's document-level Escape listener skips handled events
      setDismissed(true);
    }
  };

  return (
    <span
      className={`crd-tip-anchor ${className}`}
      // The tooltip is a child of this anchor (and bridges the gap to the trigger with a
      // ::before strip), so moving the pointer onto it keeps it open for reading.
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        setFocused(true);
        setDismissed(false);
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={onKeyDown}
    >
      {trigger}
      {/* Always rendered (hidden while closed) so aria-describedby has a target. */}
      <span
        id={tipId}
        className={`crd-tip crd-tip--${placement}`}
        role="tooltip"
        hidden={!open}
        // Long-form tooltips shouldn't inherit an eyebrow-styled anchor's uppercase/tracking --
        // a whole sentence in caps with wide letter-spacing is much harder to read than a label is.
        style={wrap ? { whiteSpace: 'normal', width: 240, textTransform: 'none', letterSpacing: 'normal' } : undefined}
      >
        {label}
      </span>
    </span>
  );
}
