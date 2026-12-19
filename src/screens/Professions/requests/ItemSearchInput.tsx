import { useId, useMemo, useState } from 'react';
import { Input } from '../../../design-system/Input';
import { useActiveOption } from '../../../design-system/useActiveOption';
import type { RecipeCatalogue } from '../../../professions/types';

const SUGGEST_CAP = 8;

interface ItemSearchInputProps {
  value: string;
  onChange: (v: string) => void;
  profession: string;
  catalogue: RecipeCatalogue;
}

/**
 * The "what you need" field for a crafting request — a typeahead against the recipe
 * catalogue (same data built for the Coverage tab), scoped to the selected profession, per
 * the user's explicit request that this search real items rather than being plain free text.
 * Not a strict picker: suggestions help, but whatever is typed still posts as-is if nothing
 * matches (a specific ilvl, a non-recipe ask) — see the design handoff's own hint copy.
 */
export function ItemSearchInput({ value, onChange, profession, catalogue }: ItemSearchInputProps) {
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return [];
    const known = new Set<string>();
    for (const recipes of Object.values(catalogue[profession] ?? {})) for (const name of recipes) known.add(name);
    return [...known].filter((name) => name.toLowerCase().includes(q)).slice(0, SUGGEST_CAP);
  }, [value, profession, catalogue]);

  const showDropdown = focused && suggestions.length > 0;
  const listId = useId();
  const optionId = (i: number) => `${listId}-opt-${i}`;
  const pick = (name: string) => {
    onChange(name);
    setFocused(false);
  };
  // A multi-line field keeps its own Arrow keys while the list is closed. While it is open,
  // Up/Down move through the suggestions and Enter takes the highlighted one (Enter with
  // nothing highlighted still starts a new line). Tabbing to the list would close it, so the
  // list is reached from the field instead.
  const { active, onKeyDown } = useActiveOption({
    count: suggestions.length,
    open: showDropdown,
    resetKey: value,
    onPick: (i) => pick(suggestions[i]),
    onClose: () => setFocused(false),
  });

  return (
    <div style={{ position: 'relative' }}>
      <Input
        label="What you need"
        multiline
        rows={3}
        placeholder="Item, recipe or enchant — mats provided?"
        hint="Anyone can post. Officers tick it off when it is done."
        value={value}
        aria-autocomplete="list"
        aria-controls={showDropdown ? listId : undefined}
        aria-activedescendant={showDropdown && active >= 0 ? optionId(active) : undefined}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          setFocused(true);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {showDropdown && (
        <div
          id={listId}
          role="listbox"
          aria-label="Matching items"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '100%',
            marginTop: 4,
            zIndex: 30,
            background: 'var(--surface-card)',
            border: '1px solid var(--border-soft)',
            borderRadius: 5,
            boxShadow: 'var(--shadow-4)',
            maxHeight: 240,
            overflow: 'auto',
          }}
        >
          {suggestions.map((name, i) => (
            <div
              key={name}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} // suppress the textarea's blur so this click reaches onClick below, not a vanished dropdown
              onClick={() => pick(name)}
              className={`crd-suggest-row${i === active ? ' crd-suggest-row--active' : ''}`}
              style={{ minHeight: 44, display: 'flex', alignItems: 'center', padding: '8px 14px', cursor: 'pointer', fontSize: 'var(--text-body-s)', color: 'var(--text-body)', borderBottom: '1px solid var(--border)' }}
            >
              {name}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
