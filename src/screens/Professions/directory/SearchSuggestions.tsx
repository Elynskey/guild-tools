import type { SuggestionGroup } from '../../../professions/directoryLogic';

interface SearchSuggestionsProps {
  groups: SuggestionGroup[];
  visible: boolean;
  /** The listbox id the search field points at with aria-controls. */
  id: string;
  /** Index into the flattened item list that the keyboard has highlighted, or -1. */
  activeIndex: number;
  optionId: (index: number) => string;
  onPickCharacter: (name: string) => void;
  onPickProfession: (name: string) => void;
  onPickRecipe: (name: string) => void;
}

export function SearchSuggestions({ groups, visible, id, activeIndex, optionId, onPickCharacter, onPickProfession, onPickRecipe }: SearchSuggestionsProps) {
  if (!visible) return null;

  const pick = (kind: 'character' | 'profession' | 'recipe', value: string) => {
    if (kind === 'character') onPickCharacter(value);
    else if (kind === 'profession') onPickProfession(value);
    else onPickRecipe(value);
  };

  let flatIndex = 0;

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Search suggestions"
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
        maxHeight: 420,
        overflow: 'auto',
      }}
    >
      {groups.map((g, gi) => {
        const labelId = `${id}-group-${gi}`;
        return (
          <div key={g.label} role="group" aria-labelledby={labelId}>
            <div
              id={labelId}
              role="presentation"
              style={{
                padding: '8px 14px 5px',
                fontSize: 'var(--text-micro)',
                letterSpacing: 'var(--tracking-eyebrow)',
                textTransform: 'uppercase',
                color: 'var(--text-faint)',
                background: 'var(--surface-raised)',
                borderBottom: '1px solid var(--border-hairline)',
              }}
            >
              {g.label}
            </div>
            {g.items.map((it) => {
              const index = flatIndex++;
              const active = index === activeIndex;
              return (
                <div
                  key={`${it.kind}-${it.value}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={active}
                  // Pointer-only: keyboard users move through these with the Arrow keys from the
                  // search field (aria-activedescendant) and pick with Enter.
                  onMouseDown={(e) => e.preventDefault()} // suppress the search field's blur so this click reaches onClick, not a vanished dropdown
                  onClick={() => pick(it.kind, it.value)}
                  className={`crd-suggest-row${active ? ' crd-suggest-row--active' : ''}`}
                  style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', borderBottom: '1px solid rgba(212,179,88,.07)' }}
                >
                  <span style={{ flex: 1, color: 'var(--text-body)', fontSize: 'var(--text-body-s)' }}>{it.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-micro)', color: 'var(--text-faint)' }}>{it.meta}</span>
                </div>
              );
            })}
          </div>
        );
      })}
      {groups.length === 0 && <div role="presentation" style={{ padding: 14, color: 'var(--text-faint)', fontSize: 'var(--text-body-s)' }}>Nothing in the guild matches that.</div>}
    </div>
  );
}
