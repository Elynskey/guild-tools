import type { HTMLAttributes, MouseEvent } from 'react';
import { Icon } from './Icon';

/** Ported from _ds_bundle.js's Tag.jsx. A real <button> when it's clickable, a plain label otherwise. */

export interface TagProps extends Omit<HTMLAttributes<HTMLElement>, 'onClick'> {
  icon?: string;
  selected?: boolean;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  onRemove?: (e: MouseEvent<HTMLElement>) => void;
}

export function Tag({ children, icon, selected = false, onClick, onRemove, className = '', ...rest }: TagProps) {
  const cls = `crd-tag${selected ? ' crd-tag--selected' : ''}${onClick ? ' crd-tag--button' : ''} ${className}`;
  const inner = (
    <>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </>
  );
  const remove = onRemove && (
    <button
      type="button"
      className="crd-tag__remove"
      aria-label="Remove"
      onClick={(e) => {
        e.stopPropagation();
        onRemove(e);
      }}
    >
      <Icon name="x" size={12} />
    </button>
  );

  // A clickable tag can't also hold a remove button (a button can't nest one), so with both,
  // the label part is the button and the remove button sits beside it inside the tag shell.
  if (onClick && remove) {
    return (
      <span className={cls.replace(' crd-tag--button', '')} {...rest}>
        <button type="button" className="crd-tag__label" aria-pressed={selected} onClick={onClick}>
          {inner}
        </button>
        {remove}
      </span>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={cls} aria-pressed={selected} onClick={onClick} {...(rest as HTMLAttributes<HTMLButtonElement>)}>
        {inner}
      </button>
    );
  }
  return (
    <span className={cls} {...rest}>
      {inner}
      {remove}
    </span>
  );
}
