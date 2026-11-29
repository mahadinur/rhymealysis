import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';
import styles from './FullscreenView.module.css';

interface FullscreenViewProps {
  onExit: () => void;
  /** Controls shown in the corner, next to the exit button. */
  controls?: ReactNode;
  children: ReactNode;
}

/**
 * Shows its content alone, centred, filling the screen. Uses the browser's
 * real fullscreen when it's allowed, and otherwise just covers the page.
 * Esc or the exit button leaves.
 */
export function FullscreenView({ onExit, controls, children }: FullscreenViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const exit = useEffectEvent(onExit);

  useEffect(() => {
    const element = ref.current;
    // Not every browser (or embedded page) allows fullscreen; covering the page still works.
    element?.requestFullscreen?.().catch(() => {});

    // Leaving browser fullscreen (Esc, F11, the browser's own button) leaves this view too.
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) exit();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exit();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onKeyDown);
    element?.focus();

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onKeyDown);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  return (
    <div
      ref={ref}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen lyrics"
      tabIndex={-1}
    >
      <div className={styles.controls}>
        {controls}
        <button
          type="button"
          className={styles.exit}
          onClick={onExit}
          aria-label="Exit fullscreen"
          title="Exit fullscreen (Esc)"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div className={styles.content}>{children}</div>
    </div>
  );
}

/** The button that opens fullscreen mode. */
export function FullscreenButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className={styles.open}
      onClick={onClick}
      aria-label="Fullscreen"
      title="Show the highlighted lyrics fullscreen"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
