import { pronunciationOf, type Pronunciation } from './dictionary';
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

const HAN = /\p{Script=Han}/u;
const HAN_RUN = /(\p{Script=Han}+)/u;
/** Longest Chinese word looked for; ipa-dict's idioms are mostly 4 characters. */
const MAX_HAN_WORD = 7;

/**
 * Splits a run of Chinese characters into dictionary words by longest match,
 * from the start and from the end, keeping whichever gives fewer pieces (and
 * fewer lone characters); ties go to the backward match, which is right more
 * often for Chinese ("研究生命" → 研究 / 生命, not 研究生 / 命).
 */
export function segmentHan(text: string, isWord: (word: string) => boolean): string[] {
  const chars = Array.from(text);
  const longest = (from: number, step: 1 | -1) => {
    for (
      let length = Math.min(MAX_HAN_WORD, step > 0 ? chars.length - from : from);
      length > 1;
      length--
    ) {
      const word = (
        step > 0 ? chars.slice(from, from + length) : chars.slice(from - length, from)
      ).join('');
      if (isWord(word)) return length;
    }
    return 1;
  };

  const forward: string[] = [];
  for (let i = 0; i < chars.length;) {
    const length = longest(i, 1);
    forward.push(chars.slice(i, i + length).join(''));
    i += length;
  }
  const backward: string[] = [];
  for (let i = chars.length; i > 0;) {
    const length = longest(i, -1);
    backward.unshift(chars.slice(i - length, i).join(''));
    i -= length;
  }

  const singles = (words: string[]) => words.filter((w) => Array.from(w).length === 1).length;
  if (forward.length !== backward.length)
    return forward.length < backward.length ? forward : backward;
  return singles(forward) < singles(backward) ? forward : backward;
}

const segmenters = new Map<string, Intl.Segmenter | null>();

/**
 * The words in a run of Chinese characters, by the browser's own word splitter
 * (ICU, which knows how common each word is) where there is one, else by
 * dictionary matching.
 */
function chineseWords(text: string, lexicon: Lexicon): string[] {
  const locale = lexicon.language.locale;
  if (!segmenters.has(locale)) {
    segmenters.set(
      locale,
      typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(locale, { granularity: 'word' })
        : null,
    );
  }
  const segmenter = segmenters.get(locale);
  if (!segmenter) return segmentHan(text, (w) => lexicon.lookup(w) !== undefined);
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

/** Chinese text: one token per word, read from the dictionary, or character by character. */
function analyzeHan(text: string, lexicon: Lexicon, nextId: () => number): Token[] {
  return chineseWords(text, lexicon).flatMap((word) => {
    const found = lexicon.lookup(word);
    if (found) return wordToken(word, found, lexicon, nextId);
    // Not in our dictionary (中国, 我爱你): read it from the dictionary words inside it.
    const pieces = segmentHan(word, (w) => lexicon.lookup(w) !== undefined);
    const readings = pieces.map((piece) => lexicon.lookup(piece));
    if (readings.every(Boolean)) {
      const ipa = readings.map((r) => r!.ipa).join(' ');
      return wordToken(word, pronunciationOf(ipa, lexicon.language.phonology), lexicon, nextId);
    }
    return pieces.flatMap((piece) =>
      wordToken(piece, lexicon.lookup(piece) ?? lexicon.estimate(piece), lexicon, nextId),
    );
  });
}

function analyzeWord(text: string, lexicon: Lexicon, nextId: () => number): Token[] {
  if (lexicon.language.han && HAN.test(text)) {
    // Chinese has no spaces: split runs of characters into words, keeping anything else (a Latin word) apart.
    return text
      .split(HAN_RUN)
      .filter(Boolean)
      .flatMap((part) =>
        HAN.test(part) ? analyzeHan(part, lexicon, nextId) : analyzeWord(part, lexicon, nextId),
      );
  }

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

  return wordToken(text, found ?? lexicon.estimate(text), lexicon, nextId);
}

function wordToken(
  text: string,
  pronunciation: Pronunciation | undefined,
  lexicon: Lexicon,
  nextId: () => number,
): Token[] {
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
