import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { LANGUAGE_BY_CODE } from '../lib/languages';
import { MAX_QUERY_LENGTH, MIN_QUERY_LETTERS, searchWords, type SearchResult } from '../lib/search';
import { searchShares } from '../lib/shareApi';
import { Flag } from './Flag';
import styles from './SearchBar.module.css';

/** How long typing must pause before searching. */
export const SEARCH_DELAY_MS = 250;

type Status = 'idle' | 'searching' | 'done' | 'error';

interface SearchBarProps {
  /** Opens a result in a new tab. */
  onOpen: (result: SearchResult) => void;
}

/** Finds shared songs by title: a search box with a dropdown of results. */
export function SearchBar({ onOpen }: SearchBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;

  const letters = searchWords(query).join('').length;
  const ready = letters >= MIN_QUERY_LETTERS;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setStatus('searching');
      searchShares(query, controller.signal).then(
        (found) => {
          setResults(found);
          setActive(0);
          setStatus('done');
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setStatus('error');
          if (!(error instanceof DOMException)) console.error(error);
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, ready]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  const choose = (result: SearchResult | undefined) => {
    if (!result) return;
    onOpen(result);
    setOpen(false);
    setQuery('');
    setResults([]);
    setStatus('idle');
    input.current?.blur();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const showing = open && ready && results.length > 0;
    if (event.key === 'ArrowDown' && showing) {
      event.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (event.key === 'ArrowUp' && showing) {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter' && showing) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === 'Escape') {
      // Don't also close anything behind the search (like fullscreen).
      event.stopPropagation();
      if (open && ready) setOpen(false);
      else setQuery('');
    }
  };

  const showList = open && ready && status !== 'idle';
  const message =
    status === 'searching' && results.length === 0
      ? 'Searching…'
      : status === 'error'
        ? 'Search isn’t working right now. Please try again.'
        : status === 'done' && results.length === 0
          ? `No shared songs called “${query.trim()}”.`
          : null;

  return (
    <div className={styles.search} ref={wrapper}>
      <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="m10.5 10.5 3.5 3.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <input
        ref={input}
        type="search"
        role="combobox"
        className={styles.input}
        placeholder="Search shared songs"
        aria-label="Search shared songs by title"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results.length ? optionId(active) : undefined}
        maxLength={MAX_QUERY_LENGTH}
        value={query}
        dir="auto"
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          if (searchWords(event.target.value).join('').length < MIN_QUERY_LETTERS) {
            setResults([]);
            setStatus('idle');
          }
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <div className={styles.popover}>
          {results.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Shared songs" className={styles.list}>
              {results.map((result, index) => (
                <li
                  key={result.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  className={styles.option}
                  onPointerEnter={() => setActive(index)}
                  // Keep focus in the box so the keyboard keeps working.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(result)}
                >
                  <Flag code={result.language} />
                  <span className={styles.title} dir="auto">
                    {result.title}
                  </span>
                  <span className={styles.language}>
                    {LANGUAGE_BY_CODE.get(result.language)?.name}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {message && (
            <p className={styles.message} role="status">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
