import type { ReactNode } from 'react';
import { Input } from '../design-system/Input';

interface FilterFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** How many rows currently show, and how many there would be with no filter. */
  shown: number;
  total: number;
  noun?: string;
  /** Extra controls that belong beside the filter (a guests switch, action buttons). */
  children?: ReactNode;
}

/**
 * A list filter that applies as you type and always says what it did: "Showing 3 of 24 raiders",
 * or "No matches" with what to do about it. The count is announced politely to screen readers.
 */
export function FilterField({ label, value, onChange, shown, total, noun = 'raiders', children }: FilterFieldProps) {
  const filtering = value.trim() !== '';
  const noun1 = total === 1 ? noun.replace(/s$/, '') : noun;
  const text = !filtering
    ? `${total} ${noun1}`
    : shown === 0
      ? `No matches. Clear the filter to see all ${total} ${noun1}.`
      : `Showing ${shown} of ${total} ${noun1}`;
  return (
    <div style={{ marginBottom: 20, display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
      <div style={{ width: 260 }}>
        <Input label={label} type="search" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
      <span className="crd-hint" role="status" aria-live="polite" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
        {text}
      </span>
      {children}
    </div>
  );
}
