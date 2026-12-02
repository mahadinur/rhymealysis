/**
 * The rhyme builder's word finder. Every word in a language's dictionary is
 * filed under its vowel sounds ("lazy" → eɪ i), so a run of syllables can be
 * filled with any words whose vowels match it, one word per piece:
 * "crazy night" (eɪ i aɪ) → "lazy" + "light", or "day" + "seaside".
 *
 * Splitting a phrase's syllables every possible way and checking each piece is
 * the idea from the original Python "rhymer".
 */
import type { WordList } from './dictionary';
import type { LanguageConfig } from './languages';
import { parseIpa } from './phonology';
import { stressedIndex } from './respell';
import { rhymeCoda } from './rhymes';

/** One syllable of the phrase being rhymed. */
export interface Sound {
  vowel: string;
  stressed: boolean;
  /**
   * The consonants that end this syllable: the word's last consonants for its
   * last syllable, otherwise those before the next syllable starts ("gol·den" → "l").
   */
  ending?: string;
}

interface Entry {
  word: string;
  /** Final consonants, ignoring a plural s/z. */
  coda: string;
  /** Which syllable has the main stress, or -1 if the language has none. */
  stress: number;
}

export interface RhymeIndex {
  /** Words by their vowel sounds joined with spaces, most common first. */
  readonly byVowels: ReadonlyMap<string, readonly Entry[]>;
}

/** Longest phrase the builder will split. 10 syllables already have 512 ways to split. */
export const MAX_SOUNDS = 10;

/** Words parsed between breaks, so building the index never freezes the page. */
const BATCH = 3000;

/** Pieces of contractions listed as words ("'s", "'re"), which can't stand alone. */
const FRAGMENT = /^['’]\p{L}{0,2}$/u;

/** Which syllable of a word is stressed, by its marks or the language's rule. */
export function stressOf(
  language: LanguageConfig,
  nuclei: readonly { stress: string }[],
  coda: string,
): number {
  return stressedIndex(
    language,
    nuclei.map((n) => n.stress === 'primary'),
    Array.from(coda).at(-1),
  );
}

/** A word's syllables as the rhyme finder sees them: vowel, stress and ending consonants. */
export function soundsOf(ipa: string, language: LanguageConfig): Sound[] {
  const { items, nuclei, nucleusItems, coda } = parseIpa(ipa, language.phonology);
  const stress = stressOf(language, nuclei, coda);
  return nuclei.map((nucleus, n) => {
    let ending = coda;
    if (n < nuclei.length - 1) {
      // Consonants between this vowel and the next: the last one starts the next
      // syllable, the rest end this one ("gol·den", "cra·zy").
      const between = items
        .slice(nucleusItems[n]!.at(-1)! + 1, nucleusItems[n + 1]![0])
        .flatMap((item) =>
          item.type === 'phone' && item.phone.kind === 'consonant' && !item.phone.syllabic
            ? [item.phone.base]
            : [],
        );
      ending = between.slice(0, -1).join('');
    }
    return { vowel: nucleus.vowel, stressed: n === stress, ending };
  });
}

const vowelKey = (sounds: readonly Sound[]) => sounds.map((s) => s.vowel).join(' ');

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Files every word under its vowel sounds. Takes a moment for big dictionaries
 * (Russian has 400,000 words), so it works in batches and lets the page breathe.
 */
export async function buildRhymeIndex(
  words: WordList,
  language: LanguageConfig,
  ranks: ReadonlyMap<string, number> = new Map(),
): Promise<RhymeIndex> {
  const byVowels = new Map<string, Entry[]>();
  let count = 0;
  for (const [word, ipa] of words) {
    if (++count % BATCH === 0) await pause();
    if (FRAGMENT.test(word)) continue;
    const { nuclei, coda } = parseIpa(ipa, language.phonology);
    if (nuclei.length === 0 || nuclei.length > MAX_SOUNDS) continue;
    const key = nuclei.map((n) => n.vowel).join(' ');
    const entry = {
      word,
      coda: rhymeCoda(coda),
      stress: stressOf(language, nuclei, coda),
    };
    const list = byVowels.get(key);
    if (list) list.push(entry);
    else byVowels.set(key, [entry]);
  }

  // Common words first; the rest keep the dictionary's order.
  const rankOf = (word: string) => ranks.get(word) ?? Infinity;
  for (const list of byVowels.values()) {
    list.sort((a, b) => rankOf(a.word) - rankOf(b.word));
  }
  return { byVowels };
}

const indexes = new WeakMap<WordList, Promise<RhymeIndex>>();

/** The index for a word list, built once and shared. */
export function rhymeIndexFor(
  words: WordList,
  language: LanguageConfig,
  loadRanks: () => Promise<ReadonlyMap<string, number>>,
): Promise<RhymeIndex> {
  let index = indexes.get(words);
  if (!index) {
    index = loadRanks()
      .catch(() => new Map<string, number>()) // Without ranks, words just come alphabetically.
      .then((ranks) => buildRhymeIndex(words, language, ranks));
    indexes.set(words, index);
  }
  return index;
}

export interface MatchOptions {
  /** Each word must also end on the same consonants as the syllable it replaces. */
  matchEnding?: boolean;
  /** Words to leave out: the ones being rhymed. */
  exclude?: ReadonlySet<string>;
}

/** Words whose vowels are exactly these sounds, best first. */
export function wordsFor(
  index: RhymeIndex,
  sounds: readonly Sound[],
  { matchEnding, exclude }: MatchOptions = {},
): string[] {
  const entries = index.byVowels.get(vowelKey(sounds)) ?? [];
  const wanted = matchEnding ? rhymeCoda(sounds.at(-1)?.ending ?? '') : undefined;
  const stress = sounds.findIndex((s) => s.stressed);

  const matches = entries.filter(
    (e) => (wanted === undefined || e.coda === wanted) && !exclude?.has(e.word),
  );
  // Prefer words stressed on the same syllable ("TO-day" doesn't fit "to-DAY"). Sorting is stable,
  // so each group stays most-common-first.
  if (stress >= 0)
    matches.sort((a, b) => Number(a.stress !== stress) - Number(b.stress !== stress));
  return matches.map((e) => e.word);
}

/** How a phrase is cut into words: the number of syllables in each, e.g. [2, 1]. */
export type Split = readonly number[];

/** The syllables each piece of a split covers. */
export function piecesOf<T>(sounds: readonly T[], split: Split): T[][] {
  const pieces: T[][] = [];
  let start = 0;
  for (const length of split) {
    pieces.push(sounds.slice(start, start + length));
    start += length;
  }
  return pieces;
}

/** The split made by a set of cuts: `cuts[i]` means a word break after syllable i. */
export function splitFromCuts(cuts: readonly boolean[]): Split {
  const split = [1];
  cuts.forEach((cut) => {
    if (cut) split.push(1);
    else split[split.length - 1]! += 1;
  });
  return split;
}

/** The cuts that make a split. */
export function cutsFromSplit(split: Split): boolean[] {
  return split.flatMap((length, i) => [
    ...Array<boolean>(length - 1).fill(false),
    ...(i < split.length - 1 ? [true] : []),
  ]);
}

/** Every split whose pieces can all be filled with real words, fewest words first. */
export function workableSplits(
  index: RhymeIndex,
  sounds: readonly Sound[],
  options: MatchOptions = {},
): Split[] {
  const n = sounds.length;
  if (n === 0 || n > MAX_SOUNDS) return [];

  // Whether any word fits sounds[start, end), remembered because pieces repeat across splits.
  const fits = new Map<string, boolean>();
  const canFill = (start: number, end: number) => {
    const key = `${start}:${end}`;
    let ok = fits.get(key);
    if (ok === undefined) {
      ok = wordsFor(index, sounds.slice(start, end), options).length > 0;
      fits.set(key, ok);
    }
    return ok;
  };

  const splits: Split[] = [];
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const cuts = Array.from({ length: n - 1 }, (_, i) => (mask & (1 << i)) !== 0);
    const split = splitFromCuts(cuts);
    let start = 0;
    const ok = split.every((length) => {
      const fine = canFill(start, start + length);
      start += length;
      return fine;
    });
    if (ok) splits.push(split);
  }
  // Fewer words read more naturally; then longer words first ("lazy light" before "lay zee light").
  return splits.sort((a, b) => a.length - b.length || compareLengths(b, a));
}

function compareLengths(a: Split, b: Split): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return 0;
}
