import { useState, type DragEvent, type KeyboardEvent } from 'react';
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

/** Where a dragged tab would land: before the tab at `index` (0…songs.length). */
interface DropTarget {
  index: number;
}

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
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);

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

  const endDrag = () => {
    setDraggingId(null);
    setDrop(null);
  };

  /** Before or after the hovered tab, depending on which half the pointer is over. */
  const handleDragOver = (event: DragEvent<HTMLDivElement>, index: number) => {
    if (!draggingId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientX > rect.left + rect.width / 2;
    const target = index + (after ? 1 : 0);
    if (drop?.index !== target) setDrop({ index: target });
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (draggingId && drop) {
      const from = songs.findIndex((s) => s.id === draggingId);
      // Removing the tab first shifts everything after it one place left.
      onMove(draggingId, drop.index > from ? drop.index - 1 : drop.index);
    }
    endDrag();
  };

  return (
    <div className={styles.bar}>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label="Songs (drag to reorder, or Alt + arrow keys)"
        onDrop={handleDrop}
        onDragOver={(event) => draggingId && event.preventDefault()}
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
          const dropSide =
            drop && draggingId !== song.id
              ? drop.index === index
                ? 'before'
                : drop.index === index + 1 && index === songs.length - 1
                  ? 'after'
                  : undefined
              : undefined;
          return (
            <div
              key={song.id}
              className={styles.tab}
              data-active={active}
              data-dragging={draggingId === song.id || undefined}
              data-drop={dropSide}
              draggable={!renaming}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', title);
                setDraggingId(song.id);
              }}
              onDragOver={(event) => handleDragOver(event, index)}
              onDragEnd={endDrag}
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
                draggable={false}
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
