import { useEffect, useState, type RefObject } from 'react';

export interface WordSelection {
  /** Ids of the selected words, in reading order. */
  ids: number[];
  /** Where the selection ends, relative to the container's content (scrolled with it). */
  anchor: { top: number; left: number };
}

/**
 * The words the user has highlighted inside `container` (words are elements
 * with `data-word-id`). Updates once the mouse or finger is lifted, not while
 * dragging, so a button placed at the selection doesn't chase the pointer.
 */
export function useWordSelection(container: RefObject<HTMLElement | null>): WordSelection | null {
  const [selection, setSelection] = useState<WordSelection | null>(null);

  useEffect(() => {
    let dragging = false;
    let frame = 0;

    const read = () => {
      const root = container.current;
      const current = document.getSelection();
      if (!root || !current || current.isCollapsed || current.rangeCount === 0) {
        setSelection(null);
        return;
      }
      const range = current.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        setSelection(null);
        return;
      }
      const ids = Array.from(root.querySelectorAll<HTMLElement>('[data-word-id]'))
        .filter((element) => range.intersectsNode(element))
        .map((element) => Number(element.dataset.wordId));
      if (ids.length === 0) {
        setSelection(null);
        return;
      }

      // jsdom has no layout, so positions there are all zero.
      const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : [];
      const end = rects[rects.length - 1];
      const box = root.getBoundingClientRect();
      const anchor = end
        ? {
            top: end.bottom - box.top + root.scrollTop,
            left: end.right - box.left + root.scrollLeft,
          }
        : { top: 0, left: 0 };
      setSelection((previous) =>
        previous &&
        previous.ids.join() === ids.join() &&
        previous.anchor.top === anchor.top &&
        previous.anchor.left === anchor.left
          ? previous
          : { ids, anchor },
      );
    };

    const schedule = () => {
      if (dragging) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    const down = (event: PointerEvent) => {
      // Clicks inside the rhyme builder or on its button shouldn't count as a new selection.
      if ((event.target as Element | null)?.closest?.('[data-keeps-selection]')) return;
      dragging = true;
    };
    const up = () => {
      if (!dragging) return;
      dragging = false;
      schedule();
    };

    document.addEventListener('selectionchange', schedule);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('keyup', schedule); // Shift+arrow selection
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', schedule);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('keyup', schedule);
    };
  }, [container]);

  return selection;
}
