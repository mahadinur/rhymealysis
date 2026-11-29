import type { Pronunciation } from './dictionary';
import type { Lexicon } from './lexicon';
import { stressedNucleus, type Stress } from './phonology';

export interface Segment {
  text: string;
  vowel?: string;
  stress?: Stress;
}

export interface WordToken {
  kind: 'word';
  /** Unique within one analysis; used to look the word up on hover. */
  id: number;
  text: string;
  segments: Segment[];
  pronunciation?: Pronunciation;
  /**
   * True when the spelling couldn't be split syllable-by-syllable, so the whole
   * word is coloured by its stressed vowel instead.
   */
  approximate: boolean;
}

export interface TextToken {
  kind: 'text';
  text: string;
}

/** A section label like "[Chorus]" on a line of its own; not part of the lyrics. */
export interface HeadingToken {
  kind: 'heading';
  /** The label without its brackets, e.g. "Chorus". */
  text: string;
}

export type Token = WordToken | TextToken | HeadingToken;
export type AnalyzedLine = Token[];

const SECTION_HEADING = /^\s*\[([^\]]*)\]\s*$/;

/** The label of a section heading line like "[Verse 1]", or null if the line is lyrics. */
export function sectionHeading(line: string): string | null {
  const match = SECTION_HEADING.exec(line);
  return match ? (match[1] ?? '').trim() : null;
}

/** Letters, optionally joined by apostrophes or hyphens; may start or end with an apostrophe. */
const WORD_PATTERN = /['‘’]?[\p{L}\p{M}]+(?:[-'‘’][\p{L}\p{M}]+)*['‘’]?/gu;

function segmentWord(
  text: string,
  pronunciation: Pronunciation,
  lexicon: Lexicon,
): Pick<WordToken, 'segments' | 'approximate'> {
  const { nuclei } = pronunciation;
  const pieces = lexicon.splitSpelling(text, pronunciation);

  if (pieces) {
    return {
      approximate: false,
      segments: pieces.map((piece, i) => ({
        text: piece,
        vowel: nuclei[i]?.vowel,
        stress: nuclei[i]?.stress,
      })),
    };
  }

  const main = stressedNucleus(nuclei);
  return {
    approximate: true,
    segments: [{ text, vowel: main?.vowel, stress: main?.stress }],
  };
}

function analyzeWord(text: string, lexicon: Lexicon, nextId: () => number): Token[] {
  const found = lexicon.lookup(text);

  if (!found && text.includes('-')) {
    // Not in the word list as one word: colour each part ("sun-kissed" → "sun", "kissed").
    return text
      .split(/(-)/)
      .filter(Boolean)
      .flatMap((part) =>
        part === '-' ? [{ kind: 'text', text: part }] : analyzeWord(part, lexicon, nextId),
      );
  }

  const elision = !lexicon.language.english && /^([^'‘’]+['‘’])(.+)$/u.exec(text);
  if (!found && elision) {
    // French-style elision: "l'amour" → "l'" + "amour".
    return [elision[1]!, elision[2]!].flatMap((part) => analyzeWord(part, lexicon, nextId));
  }

  const pronunciation = found ?? lexicon.estimate(text);
  const id = nextId();
  if (!pronunciation || pronunciation.nuclei.length === 0) {
    return [{ kind: 'word', id, text, segments: [{ text }], approximate: false }];
  }

  return [{ kind: 'word', id, text, pronunciation, ...segmentWord(text, pronunciation, lexicon) }];
}

/**
 * Breaks text into lines of words and in-between text (spaces, punctuation,
 * numbers). Section headings like "[Chorus]" become a single heading token.
 * Words missing from the language's word list get an estimated pronunciation.
 */
export function analyzeText(text: string, lexicon: Lexicon): AnalyzedLine[] {
  let counter = 0;
  const nextId = () => counter++;

  return text.split(/\r?\n/).map((line) => {
    const heading = sectionHeading(line);
    if (heading !== null) return [{ kind: 'heading', text: heading }];

    const tokens: Token[] = [];
    let cursor = 0;

    for (const match of line.matchAll(WORD_PATTERN)) {
      if (match.index > cursor)
        tokens.push({ kind: 'text', text: line.slice(cursor, match.index) });
      tokens.push(...analyzeWord(match[0], lexicon, nextId));
      cursor = match.index + match[0].length;
    }
    if (cursor < line.length) tokens.push({ kind: 'text', text: line.slice(cursor) });

    return tokens;
  });
}
