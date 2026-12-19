import type { HTMLAttributes, MouseEvent } from 'react';
import { Icon } from './Icon';

/**
 * Ported from _ds_bundle.js's Tag.jsx.
 *
 * A clickable tag is a real <button>, a toggle, so it carries aria-pressed from `selected`.
 * The remove control is its own button. A tag with both is a plain span holding two
 * sibling buttons, because a button can't contain another button.
 */

export interface TagProps extends HTMLAttributes<HTMLElement> {
  icon?: string;
  selected?: boolean;
  onRemove?: (e: MouseEvent<HTMLButtonElement>) => void;
  /** Accessible name for the remove button, e.g. "Remove Alchemy". */
  removeLabel?: string;
}

export function Tag({ children, icon, selected = false, onClick, onRemove, removeLabel = 'Remove', className = '', ...rest }: TagProps) {
  const content = (
    <>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </>
  );
  const base = `crd-tag${selected ? ' crd-tag--selected' : ''}`;

  if (onClick && !onRemove) {
    return (
      <button type="button" className={`${base} crd-tag--button ${className}`} onClick={onClick} aria-pressed={selected} {...rest}>
        {content}
      </button>
    );
  }

  return (
    <span className={`${base} ${className}`} {...rest}>
      {onClick ? (
        <button type="button" className="crd-tag__main" onClick={onClick} aria-pressed={selected}>
          {content}
        </button>
      ) : (
        content
      )}
      {onRemove && (
        <button
          type="button"
          className="crd-tag__remove"
          aria-label={removeLabel}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(e);
          }}
        >
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  );
}
