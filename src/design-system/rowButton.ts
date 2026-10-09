import type { KeyboardEvent } from 'react';

/**
 * Props that make a whole grid row act as a button: click, Enter or Space, a tab stop,
 * and (when you know it) aria-expanded. For rows that contain their own links or controls,
 * where a real <button> can't legally wrap them. A row with nothing nested should just be a
 * <button>. Keys are only handled when the row itself has focus, so Space inside a nested
 * input still types a space.
 */
export function rowButton(onActivate: () => void, expanded?: boolean) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-expanded': expanded,
    onClick: onActivate,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
        e.preventDefault();
        onActivate();
      }
    },
  };
}
