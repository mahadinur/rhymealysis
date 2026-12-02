import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { WordToken } from '../lib/analyze';
import { wordKey } from '../lib/dictionary';
import type { LanguageConfig } from '../lib/languages';
import {
  MAX_SOUNDS,
  cutsFromSplit,
  piecesOf,
  splitFromCuts,
  stressOf,
  wordsFor,
  workableSplits,
  type RhymeIndex,
  type Sound,
  type Split,
} from '../lib/rhymeIndex';
import { OVERFLOW_STYLE, type VowelStyle } from '../lib/vowels';
import styles from './RhymeBuilder.module.css';

/** Words listed per column; past this they're too rare to be useful. */
const SHOWN = 150;
/** Shuffle picks from this many of the most common words in each column. */
const SHUFFLE_FROM = 25;
/** Split shortcuts shown before "more". */
const SHORTCUTS = 6;
const COPY_FEEDBACK_MS = 1500;

interface RhymeBuilderProps {
  /** The selected words, in order. Words without a pronunciation are skipped. */
  words: readonly WordToken[];
  /** Null while the word index is still being built. */
  index: RhymeIndex | null;
  palette: ReadonlyMap<string, VowelStyle>;
  language: LanguageConfig;
  /** Whether the last word must end on the same consonants. */
  matchEnding: boolean;
  onMatchEndingChange: (value: boolean) => void;
  onClose: () => void;
  /** Where to open, relative to the scrolling lyrics: just below the selection. */
  position: { top: number; left: number };
}

interface Syllable extends Sound {
  /** The letters of this syllable in the lyrics, if the word could be split. */
  text: string;
}

/** The syllables of the selection, with their spelling where it's known. */
function syllablesOf(words: readonly WordToken[], language: LanguageConfig): Syllable[] {
  return words.flatMap((word) => {
    const nuclei = word.pronunciation?.nuclei ?? [];
    const stress = stressOf(language, nuclei, word.pronunciation?.coda ?? '');
    const spelled = word.approximate ? [] : word.segments.filter((s) => s.vowel);
    return nuclei.map((n, i) => ({
      vowel: n.vowel,
      stressed: i === stress,
      text: spelled.length === nuclei.length ? spelled[i]!.text : n.vowel,
    }));
  });
}

/** Sorts by a score, lowest first, keeping the existing order within each score. */
function stableSort<T>(items: T[], score: (item: T) => number): T[] {
  return items
    .map((item, i) => [score(item), i, item] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([, , item]) => item);
}

const splitLabel = (split: Split) => split.join(' + ');
const sameSplit = (a: Split, b: Split) => a.join() === b.join();

/**
 * Finds words to rhyme with a selected phrase: its syllables can be cut into
 * any number of words, and each piece gets a column of words with the same vowels.
 */
export function RhymeBuilder({
  words,
  index,
  palette,
  language,
  matchEnding,
  onMatchEndingChange,
  onClose,
  position,
}: RhymeBuilderProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const spoken = useMemo(() => words.filter((w) => w.pronunciation?.nuclei.length), [words]);
  const syllables = useMemo(() => syllablesOf(spoken, language), [spoken, language]);
  const phrase = spoken.map((w) => w.text).join(' ');

  // Start split the way the lyrics are: "crazy night" → 2 + 1.
  const [cuts, setCuts] = useState(() =>
    cutsFromSplit(spoken.map((w) => w.pronunciation!.nuclei.length)),
  );
  const [picks, setPicks] = useState<Record<number, string>>({});
  const [showAllSplits, setShowAllSplits] = useState(false);
  const [copied, setCopied] = useState(false);

  const split = useMemo(() => splitFromCuts(cuts), [cuts]);
  const pieces = useMemo(() => piecesOf(syllables, split), [syllables, split]);
  const options = useMemo(
    () => ({
      coda: matchEnding ? spoken.at(-1)?.pronunciation?.coda : undefined,
      exclude: new Set(spoken.map((w) => wordKey(w.text, language.locale))),
    }),
    [matchEnding, spoken, language.locale],
  );
  const functionWords = useMemo(
    () => new Set(language.functionWords?.split(' ') ?? []),
    [language.functionWords],
  );

  const splits = useMemo(
    () => (index ? workableSplits(index, syllables, options) : []),
    [index, syllables, options],
  );
  const splitKey = split.join();
  const columns = useMemo(
    () =>
      index
        ? pieces.map((piece, i) =>
            // "a", "the", "we" are common but make dull rhymes, so they go to the bottom.
            stableSort(
              wordsFor(
                index,
                piece,
                i === pieces.length - 1 ? options : { exclude: options.exclude },
              ),
              (word) => (functionWords.has(word) ? 1 : 0),
            ),
          )
        : [],
    [index, pieces, options, functionWords],
  );

  const line = columns.map((list, i) => picks[i] ?? list[0] ?? '…').join(' ');

  useEffect(() => {
    dialog.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    const onPointer = (event: PointerEvent) => {
      if (!dialog.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [onClose]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const chooseSplit = (next: Split) => {
    setCuts(cutsFromSplit(next));
    setPicks({});
  };
  const toggleCut = (i: number) => {
    setCuts((previous) => previous.map((cut, j) => (j === i ? !cut : cut)));
    setPicks({});
  };
  const shuffle = () => {
    const next: Record<number, string> = {};
    columns.forEach((list, i) => {
      const pool = list.slice(0, SHUFFLE_FROM);
      if (pool.length) next[i] = pool[Math.floor(Math.random() * pool.length)]!;
    });
    setPicks(next);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
    } catch {
      // Clipboard blocked; the line is still there to select by hand.
    }
  };

  const current = splits.find((s) => sameSplit(s, split));
  const firstFew = showAllSplits ? splits : splits.slice(0, SHORTCUTS);
  // Keep the chosen split visible even when it's not among the first few.
  const shortcuts = current && !firstFew.includes(current) ? [...firstFew, current] : firstFew;

  let body;
  if (syllables.length === 0) {
    body = (
      <p className={styles.message}>
        These words aren't in the dictionary, so there's nothing to match.
      </p>
    );
  } else if (syllables.length > MAX_SOUNDS) {
    body = (
      <p className={styles.message}>
        That's {syllables.length} syllables. Select {MAX_SOUNDS} or fewer to find rhymes.
      </p>
    );
  } else {
    body = (
      <>
        <div className={styles.sounds} role="group" aria-label="Syllables and word breaks">
          {syllables.map((syllable, i) => {
            const info = palette.get(syllable.vowel) ?? OVERFLOW_STYLE;
            return (
              <span key={i} className={styles.soundGroup}>
                <span
                  className={styles.sound}
                  style={{ color: info.color, backgroundColor: info.background }}
                  title={`/${syllable.vowel}/${syllable.stressed ? ', stressed' : ''}`}
                >
                  {syllable.text}
                </span>
                {i < syllables.length - 1 && (
                  <button
                    type="button"
                    className={styles.cut}
                    aria-pressed={cuts[i]}
                    aria-label={`Word break between ${syllable.text} and ${syllables[i + 1]!.text}`}
                    title={cuts[i] ? 'Join into one word' : 'Split into two words'}
                    onClick={() => toggleCut(i)}
                  />
                )}
              </span>
            );
          })}
        </div>

        {index && (
          <div className={styles.splits} role="group" aria-label="Ways to split into words">
            {shortcuts.map((s) => (
              <button
                key={s.join()}
                type="button"
                className={styles.split}
                aria-pressed={sameSplit(s, split)}
                onClick={() => chooseSplit(s)}
              >
                {splitLabel(s)}
              </button>
            ))}
            {!showAllSplits && splits.length > SHORTCUTS && (
              <button type="button" className={styles.more} onClick={() => setShowAllSplits(true)}>
                {splits.length - SHORTCUTS} more
              </button>
            )}
            {splits.length === 0 && (
              <span className={styles.note}>No mix of real words fits these sounds.</span>
            )}
          </div>
        )}

        {index ? (
          <div
            className={styles.columns}
            style={{ gridTemplateColumns: `repeat(${pieces.length}, minmax(7rem, 1fr))` }}
          >
            {pieces.map((piece, i) => {
              const list = columns[i] ?? [];
              const chosen = picks[i] ?? list[0];
              const label = piece.map((s) => s.text).join('·');
              return (
                <div key={`${splitKey}-${i}`} className={styles.column}>
                  <div className={styles.columnHead} title={piece.map((s) => s.vowel).join(' ')}>
                    {piece.map((s, j) => {
                      const info = palette.get(s.vowel) ?? OVERFLOW_STYLE;
                      return (
                        <span
                          key={j}
                          className={styles.dot}
                          style={{ backgroundColor: info.background ?? info.color }}
                        />
                      );
                    })}
                    <span className={styles.columnLabel}>{label}</span>
                  </div>
                  {list.length === 0 ? (
                    <p className={styles.empty}>
                      No word fits.{' '}
                      {piece.length > 1 ? 'Try splitting it.' : 'Try joining it to a neighbour.'}
                    </p>
                  ) : (
                    <ul className={styles.list} aria-label={`Words for ${label}`}>
                      {list.slice(0, SHOWN).map((word) => (
                        <li key={word}>
                          <button
                            type="button"
                            className={styles.word}
                            aria-pressed={word === chosen}
                            onClick={() => setPicks((p) => ({ ...p, [i]: word }))}
                          >
                            {word}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className={styles.message}>Gathering words…</p>
        )}

        <div className={styles.footer}>
          <span className={styles.lineLabel}>Your line</span>
          <output className={styles.line} aria-live="polite">
            {index ? line : '…'}
          </output>
          <button type="button" className={styles.action} onClick={shuffle} disabled={!index}>
            Shuffle
          </button>
          <button type="button" className={styles.action} onClick={copy} disabled={!index}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </>
    );
  }

  return (
    <div
      ref={dialog}
      className={styles.builder}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-keeps-selection
      style={{ '--x': `${position.left}px`, '--y': `${position.top}px` } as CSSProperties}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Rhymes for <span className={styles.phrase}>{phrase || 'your selection'}</span>
        </h2>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={matchEnding}
            onChange={(event) => onMatchEndingChange(event.target.checked)}
          />
          Match the ending
        </label>
        <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {body}
    </div>
  );
}
