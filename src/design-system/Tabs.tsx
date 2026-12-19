import { useRef, type HTMLAttributes, type KeyboardEvent } from 'react';

/** Ported from _ds_bundle.js's Tabs.jsx. Real ARIA tabs: one tab stop, arrow keys / Home / End move between them. */

export interface TabDef {
  value: string;
  label: string;
  count?: number;
}

export interface TabsProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> {
  tabs: TabDef[];
  value: string;
  onChange: (value: string) => void;
}

export function Tabs({ tabs = [], value, onChange, className = '', ...rest }: TabsProps) {
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.value === value);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next].value);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div ref={list} className={`crd-tabs ${className}`} role="tablist" onKeyDown={onKeyDown} {...rest}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          className="crd-tab"
          aria-selected={value === tab.value}
          tabIndex={value === tab.value ? 0 : -1}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
          {tab.count != null && <span className="crd-tab__count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
