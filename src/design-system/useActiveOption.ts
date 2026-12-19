import { useEffect, useState, type KeyboardEvent } from 'react';

/**
 * Keyboard support for a popup list driven from a text field or a select button
 * (the ARIA combobox pattern with aria-activedescendant): focus stays on the field,
 * Arrow keys move a highlighted option, Enter picks it, Escape closes.
 *
 * `resetKey` resets the highlight to `initialIndex` when the list's contents change (e.g. the query).
 * Keys are only taken over while `open` is true, so a closed list leaves the field's
 * own Arrow/Enter behaviour alone.
 */
export function useActiveOption({
  count,
  open,
  resetKey,
  onPick,
  onClose,
  onOpen,
  initialIndex = -1,
}: {
  count: number;
  open: boolean;
  resetKey?: unknown;
  onPick: (index: number) => void;
  onClose: () => void;
  /** For a select button: Arrow keys on the closed button open the list. */
  onOpen?: () => void;
  /** Option highlighted when the list opens or resets, e.g. the current value. -1 for none. */
  initialIndex?: number;
}) {
  const [active, setActive] = useState(initialIndex);

  useEffect(() => {
    setActive(initialIndex);
  }, [resetKey, open, count, initialIndex]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!open) {
      if (onOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        onOpen();
      }
      return;
    }
    if (count === 0) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => (i + 1) % count);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => (i <= 0 ? count - 1 : i - 1));
        break;
      case 'Home':
        if (onOpen) {
          e.preventDefault();
          setActive(0);
        }
        break;
      case 'End':
        if (onOpen) {
          e.preventDefault();
          setActive(count - 1);
        }
        break;
      case 'Enter':
        // Enter only. Space is left alone: in a text field it types a space, and on a
        // select button its native click (fired on key-up) would reopen the list.
        if (active >= 0 && active < count) {
          e.preventDefault();
          onPick(active);
        }
        break;
      case 'Escape':
        e.preventDefault();
        onClose();
        break;
      case 'Tab':
        onClose();
        break;
    }
  };

  return { active, setActive, onKeyDown };
}
