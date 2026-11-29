import { memo, type MouseEvent } from 'react';
import type { AnalyzedLine, Segment, WordToken } from '../lib/analyze';
import { syllableKey, type RhymeAnalysis } from '../lib/rhymes';
import { OVERFLOW_STYLE, type VowelStyle } from '../lib/vowels';
import styles from './RhymeView.module.css';

interface RhymeViewProps {
  lines: AnalyzedLine[];
  /** Colour for each vowel sound. */
  palette: ReadonlyMap<string, VowelStyle>;
  /** When set, every other vowel sound is dimmed. */
  focusedVowel: string | null;
  /** Larger text, for fullscreen mode. */
  large?: boolean;
  /** When set, only syllables that are part of a rhyme are coloured. */
  rhymes: RhymeAnalysis | null;
  onHoverWord: (id: number | null) => void;
}

interface SegmentSpanProps {
  segment: Segment;
  palette: ReadonlyMap<string, VowelStyle>;
  focusedVowel: string | null;
  /** Render as plain, dimmed text (not part of a rhyme). */
  quiet: boolean;
}

function SegmentSpan({ segment, palette, focusedVowel, quiet }: SegmentSpanProps) {
  const info = segment.vowel ? (palette.get(segment.vowel) ?? OVERFLOW_STYLE) : undefined;
  if (!info) return <>{segment.text}</>;
  if (quiet) return <span className={styles.quiet}>{segment.text}</span>;

  const dimmed = focusedVowel !== null && segment.vowel !== focusedVowel;
  return (
    <span
      className={info.background ? styles.chip : undefined}
      style={{ color: info.color, backgroundColor: info.background, opacity: dimmed ? 0.15 : 1 }}
      data-vowel={segment.vowel}
    >
      {segment.text}
    </span>
  );
}

/** Whether segment `index` of `word` is part of a rhyme. */
function isRhyming(word: WordToken, index: number, rhymes: RhymeAnalysis): boolean {
  if (!word.approximate) return rhymes.syllables.has(syllableKey(word.id, index));
  // An unsplit word is one segment standing for all its syllables.
  const count = word.pronunciation?.nuclei.length ?? 0;
  return Array.from({ length: count }, (_, i) => syllableKey(word.id, i)).some((key) =>
    rhymes.syllables.has(key),
  );
}

function wordIdFrom(event: MouseEvent<HTMLElement>): number | null {
  const element = (event.target as HTMLElement).closest<HTMLElement>('[data-word-id]');
  return element ? Number(element.dataset.wordId) : null;
}

/** The colour-coded lyrics. Memoised so hovering a word doesn't re-render the whole text. */
export const RhymeView = memo(function RhymeView({
  lines,
  palette,
  focusedVowel,
  large = false,
  rhymes,
  onHoverWord,
}: RhymeViewProps) {
  return (
    <div
      className={large ? `${styles.view} ${styles.large}` : styles.view}
      onMouseOver={(event) => onHoverWord(wordIdFrom(event))}
      onMouseLeave={() => onHoverWord(null)}
    >
      {lines.map((line, lineIndex) =>
        line[0]?.kind === 'heading' ? (
          <h2 key={lineIndex} className={styles.heading}>
            {line[0].text}
          </h2>
        ) : (
          <p key={lineIndex} className={styles.line}>
            {line.map((token, tokenIndex) =>
              token.kind !== 'word' ? (
                token.text
              ) : (
                <span
                  key={tokenIndex}
                  className={[
                    styles.word,
                    !token.pronunciation && (rhymes ? styles.quiet : styles.unknown),
                    token.pronunciation?.estimated && styles.estimated,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-word-id={token.id}
                >
                  {token.segments.map((segment, segmentIndex) => (
                    <SegmentSpan
                      key={segmentIndex}
                      segment={segment}
                      palette={palette}
                      focusedVowel={focusedVowel}
                      quiet={rhymes !== null && !isRhyming(token, segmentIndex, rhymes)}
                    />
                  ))}
                </span>
              ),
            )}
          </p>
        ),
      )}
    </div>
  );
});
