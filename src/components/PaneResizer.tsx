import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { MAX_EDITOR_PERCENT, MIN_EDITOR_PERCENT, clampEditorPercent } from '../lib/layout';
import styles from './PaneResizer.module.css';

interface PaneResizerProps {
  /** The layout grid; its `--editor-width` sets the lyrics column's width. */
  container: RefObject<HTMLElement | null>;
  /** The lyrics column's width, as a percentage of the layout. */
  percent: number;
  /** Called with the new width when a drag or key press finishes. */
  onChange: (percent: number) => void;
  /** Double-click: back to the default width. */
  onReset: () => void;
}

/**
 * The draggable divider between the lyrics and the analysis. While dragging it
 * sets the CSS variable directly rather than through React, so the columns
 * follow the pointer without re-rendering the app on every move.
 */
export function PaneResizer({ container, percent, onChange, onReset }: PaneResizerProps) {
  const dragging = useRef<{ latest: number } | null>(null);

  const show = (value: number) =>
    container.current?.style.setProperty('--editor-width', `${value}%`);

  const percentAt = (clientX: number) => {
    const box = container.current?.getBoundingClientRect();
    if (!box || box.width === 0) return percent;
    return clampEditorPercent(((clientX - box.left) / box.width) * 100);
  };

  const stop = (commit: boolean) => {
    const drag = dragging.current;
    if (!drag) return;
    dragging.current = null;
    document.documentElement.removeAttribute('data-resizing');
    if (commit) onChange(Math.round(drag.latest * 10) / 10);
    else show(percent);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault(); // no text selection, and keep focus where it is
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragging.current = { latest: percent };
    document.documentElement.setAttribute('data-resizing', '');
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current.latest = percentAt(event.clientX);
    show(dragging.current.latest);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && dragging.current) {
      event.preventDefault();
      stop(false);
      return;
    }
    const step = event.shiftKey ? 10 : 2;
    const next =
      event.key === 'ArrowLeft'
        ? percent - step
        : event.key === 'ArrowRight'
          ? percent + step
          : event.key === 'Home'
            ? MIN_EDITOR_PERCENT
            : event.key === 'End'
              ? MAX_EDITOR_PERCENT
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(clampEditorPercent(next));
  };

  return (
    <div
      className={styles.handle}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the lyrics panel"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={MIN_EDITOR_PERCENT}
      aria-valuemax={MAX_EDITOR_PERCENT}
      tabIndex={0}
      title="Drag to resize (double-click to reset)"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => stop(true)}
      onPointerCancel={() => stop(false)}
      onLostPointerCapture={() => stop(true)}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
    />
  );
}
