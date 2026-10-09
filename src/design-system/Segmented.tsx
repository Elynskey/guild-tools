import { useId } from 'react';

export interface SegmentedOption {
  value: string;
  label: string;
}

export interface SegmentedProps {
  /** Names the group for screen readers (and is shown above it when `showLabel` is set). */
  label: string;
  showLabel?: boolean;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * 2–5 mutually exclusive states (a view switcher, Present/Late/Absent). Real radio inputs
 * underneath, so it's one tab stop and arrow keys move the choice. For sibling *views of one
 * page* that deserve their own URL, use Tabs instead.
 */
export function Segmented({ label, showLabel = false, options, value, onChange }: SegmentedProps) {
  const name = useId();
  return (
    <div className="crd-field">
      {showLabel && <span className="crd-label">{label}</span>}
      <div className="crd-seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label key={o.value} className="crd-seg__opt" data-selected={value === o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}
