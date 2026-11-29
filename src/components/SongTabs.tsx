import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { songTitle, type Song } from '../lib/songs';
import styles from './SongTabs.module.css';

interface SongTabsProps {
  songs: readonly Song[];
  activeId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onRename: (id: string, title: string) => void;
  /** Move a tab so it ends up at `toIndex`. */
  onMove: (id: string, toIndex: number) => void;
}

/** How far the pointer must move before a press on a tab becomes a drag (so clicks still work). */
const DRAG_THRESHOLD_PX = 5;
/** How long a dropped tab takes to glide into place. Matches the CSS. */
export const SETTLE_MS = 160;
/** Near this close to either end of the strip, dragging scrolls it. */
const AUTO_SCROLL_EDGE_PX = 40;

/** A tab being dragged, as rendered. */
interface DragState {
  id: string;
  from: number;
  /** Where it will land if dropped now. */
  target: number;
  /** How far it has moved, in px. */
  dx: number;
  /** How far the tabs it passes move to make room: its width plus the gap. */
  shift: number;
  /** Dropped, and gliding into place. */
  settling: boolean;
}

/** The pointer side of a drag, kept out of React state. */
interface DragSession {
  id: string;
  from: number;
  startX: number;
  startScroll: number;
  pointerX: number;
  started: boolean;
  /** Where it would land if dropped now. */
  target: number;
  /** The tabs' positions when the drag started. */
  rects: DOMRect[];
  shift: number;
  frame: number;
  stop: () => void;
}

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function SongTabs({
  songs,
  activeId,
  onSelect,
  onAdd,
  onClose,
  onRename,
  onMove,
}: SongTabsProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  /** For one frame after a drop: no transitions, so the reordered tabs don't jump. */
  const [instant, setInstant] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const session = useRef<DragSession | null>(null);

  useEffect(() => {
    if (!instant) return;
    const frame = requestAnimationFrame(() => setInstant(false));
    return () => cancelAnimationFrame(frame);
  }, [instant]);

  // Stop listening if the tab bar goes away mid-drag.
  useEffect(() => () => session.current?.stop(), []);

  const focusTab = (id: string) =>
    requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.focus());

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const song = songs[index]!;

    if (event.altKey) {
      // Alt + arrow moves the tab itself.
      const to = index + step;
      if (to < 0 || to >= songs.length) return;
      onMove(song.id, to);
      focusTab(song.id);
      return;
    }

    // Plain arrows move between tabs, as in any tab bar.
    const next = songs[(index + step + songs.length) % songs.length]!;
    onSelect(next.id);
    focusTab(next.id);
  };

  /** Moves the dragged tab with the pointer, and works out where it would land. */
  const follow = (current: DragSession) => {
    const { rects, from } = current;
    const scrolled = (strip.current?.scrollLeft ?? 0) - current.startScroll;
    const dragged = rects[from]!;
    const moved = current.pointerX - current.startX + scrolled;
    // The tab stops at the ends of the strip...
    const dx = Math.min(
      Math.max(moved, rects[0]!.left - dragged.left),
      rects.at(-1)!.right - dragged.right,
    );
    // ...but where it lands follows the pointer, so it can always reach either end: after
    // every other tab whose middle it has passed.
    const middle = dragged.left + dragged.width / 2 + moved;
    const target = rects.filter((r, i) => i !== from && r.left + r.width / 2 < middle).length;
    current.target = target;
    setDrag({ id: current.id, from, target, dx, shift: current.shift, settling: false });
  };

  /** While the pointer is near either end of the strip, scroll it. */
  const autoScroll = (current: DragSession) => {
    const box = strip.current?.getBoundingClientRect();
    if (strip.current && box && box.width > 0) {
      const fromLeft = current.pointerX - box.left;
      const fromRight = box.right - current.pointerX;
      const speed =
        fromLeft < AUTO_SCROLL_EDGE_PX
          ? -Math.ceil((AUTO_SCROLL_EDGE_PX - fromLeft) / 4)
          : fromRight < AUTO_SCROLL_EDGE_PX
            ? Math.ceil((AUTO_SCROLL_EDGE_PX - fromRight) / 4)
            : 0;
      if (speed) {
        strip.current.scrollLeft += speed;
        follow(current);
      }
    }
    current.frame = requestAnimationFrame(() => autoScroll(current));
  };

  const start = (current: DragSession) => {
    const tabs = Array.from(strip.current?.querySelectorAll<HTMLElement>('[data-tab]') ?? []);
    current.rects = tabs.map((tab) => tab.getBoundingClientRect());
    const gap = current.rects.length > 1 ? current.rects[1]!.left - current.rects[0]!.right : 0;
    current.shift = current.rects[current.from]!.width + Math.max(0, gap);
    current.started = true;
    onSelect(current.id);
    current.frame = requestAnimationFrame(() => autoScroll(current));
  };

  /** Drops the tab where it is (or back where it was), letting it glide into place first. */
  const finish = (commit: boolean) => {
    const current = session.current;
    current?.stop();
    session.current = null;
    if (!current?.started) return;

    const { rects, from } = current;
    const target = commit ? current.target : from;
    const dx =
      target > from
        ? rects[target]!.right - rects[from]!.right
        : target < from
          ? rects[target]!.left - rects[from]!.left
          : 0;
    setDrag({ id: current.id, from, target, dx, shift: current.shift, settling: true });
    window.setTimeout(
      () => {
        if (target !== from) onMove(current.id, target);
        setInstant(true);
        setDrag(null);
      },
      prefersReducedMotion() ? 0 : SETTLE_MS,
    );
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>, index: number) => {
    // Mouse and pen only: on touch screens a sideways swipe scrolls the strip.
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (renamingId || drag || (event.target as HTMLElement).closest('[data-no-drag]')) return;

    const onPointerMove = (move: PointerEvent) => {
      const current = session.current;
      if (!current) return;
      current.pointerX = move.clientX;
      if (!current.started) {
        if (Math.abs(move.clientX - current.startX) < DRAG_THRESHOLD_PX) return;
        start(current);
      }
      move.preventDefault();
      follow(current);
    };
    const onPointerUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (key: globalThis.KeyboardEvent) => {
      if (key.key === 'Escape' && session.current?.started) {
        key.preventDefault();
        key.stopPropagation();
        finish(false);
      }
    };

    session.current = {
      id: songs[index]!.id,
      from: index,
      startX: event.clientX,
      startScroll: strip.current?.scrollLeft ?? 0,
      pointerX: event.clientX,
      started: false,
      target: index,
      rects: [],
      shift: 0,
      frame: 0,
      stop: () => {
        cancelAnimationFrame(session.current?.frame ?? 0);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey, true);
      },
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  };

  /** How far each tab is moved while dragging: the dragged one with the pointer, others out of its way. */
  const offsetOf = (index: number, id: string): number => {
    if (!drag) return 0;
    if (id === drag.id) return drag.dx;
    if (drag.from < index && index <= drag.target) return -drag.shift;
    if (drag.target <= index && index < drag.from) return drag.shift;
    return 0;
  };

  return (
    <div className={styles.bar}>
      <div
        ref={strip}
        className={styles.tabs}
        role="tablist"
        aria-label="Songs (drag to reorder, or Alt + arrow keys)"
        data-dragging={drag ? true : undefined}
        data-instant={instant || undefined}
        onWheel={(event) => {
          // With lots of tabs, the mouse wheel scrolls the strip sideways.
          if (event.deltaY !== 0 && event.deltaX === 0)
            event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {songs.map((song, index) => {
          const active = song.id === activeId;
          const title = songTitle(song);
          const renaming = renamingId === song.id;
          const lifted = drag?.id === song.id;
          const offset = offsetOf(index, song.id);
          return (
            <div
              key={song.id}
              className={styles.tab}
              data-tab=""
              data-active={active}
              data-lifted={(lifted && !drag?.settling) || undefined}
              data-settling={(lifted && drag?.settling) || undefined}
              style={offset ? { translate: `${offset}px 0` } : undefined}
              onPointerDown={(event) => handlePointerDown(event, index)}
            >
              {renaming ? (
                <input
                  className={styles.rename}
                  aria-label="Song name"
                  defaultValue={song.title ?? ''}
                  placeholder={title}
                  autoFocus
                  onFocus={(event) => event.target.select()}
                  onBlur={(event) => {
                    onRename(song.id, event.target.value);
                    setRenamingId(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                    if (event.key === 'Escape') setRenamingId(null);
                  }}
                />
              ) : (
                <button
                  id={`tab-${song.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  className={styles.label}
                  dir="auto"
                  title={`${title} (double-click to rename, drag to move)`}
                  onClick={() => onSelect(song.id)}
                  onDoubleClick={() => setRenamingId(song.id)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                >
                  {title}
                </button>
              )}
              <button
                type="button"
                className={styles.close}
                aria-label={`Close ${title}`}
                title="Close"
                data-no-drag=""
                onClick={() => onClose(song.id)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className={styles.add}
        aria-label="New song"
        title="New song"
        onClick={onAdd}
      >
        +
      </button>
    </div>
  );
}
