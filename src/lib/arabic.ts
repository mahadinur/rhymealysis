/**
 * Arabic lookups. Arabic is written without its short vowels, so the word list
 * is keyed by the bare consonant skeleton (كتب), and lyrics may still carry
 * vowel marks, variant spellings, and little words joined to the front
 * ("and", "with", "the": والشمس = و + الشمس). Used by the app and the build script.
 */
import type { WordList } from './dictionary';

/** Just what a lookup needs from a word list. */
type Words = Pick<WordList, 'get'>;

/** Short-vowel marks (harakat), shadda, sukun, Quranic marks and the tatweel (ـ): not in the word list. */
const MARKS = /[ً-ٰٟۖ-ۭـ]/u;
const MARKS_ALL = new RegExp(MARKS.source, 'gu');

export const isArabicMark = (char: string) => MARKS.test(char);

export const stripArabicMarks = (word: string) => word.replace(MARKS_ALL, '');

/** Consonants the article ال assimilates to ("sun letters": الشمس aʃʃams), longest first. */
export const SUN_LETTERS: readonly string[] = [
  'sˤ',
  'dˤ',
  'tˤ',
  'ðˤ',
  't',
  'θ',
  'd',
  'ð',
  'r',
  'z',
  's',
  'ʃ',
  'l',
  'n',
];

/** Spellings people type for the same word: a plain ا for أ/إ/آ, and ه for a final ة. */
function commonVariants(key: string): string[] {
  const plainAlef = key.replace(/[أإآ]/gu, 'ا');
  const variants = [key, plainAlef];
  for (const k of [key, plainAlef]) if (k.endsWith('ه')) variants.push(`${k.slice(0, -1)}ة`);
  return [...new Set(variants)];
}

/** A last resort, since it can change the word: final ى and ي swapped. */
function swappedEnding(key: string): string[] {
  return commonVariants(key).flatMap((k) =>
    k.endsWith('ى') ? [`${k.slice(0, -1)}ي`] : k.endsWith('ي') ? [`${k.slice(0, -1)}ى`] : [],
  );
}

/**
 * Letters joined to the front of the next word, with their sound: and (و),
 * so (ف), with/by (ب), for/to (ل), like (ك), will (س), and pairs of them.
 * Longest first, so وب is tried before و.
 */
export const PROCLITICS: ReadonlyArray<readonly [letters: string, sound: string]> = [
  ['وب', 'wabi'],
  ['فب', 'fabi'],
  ['ول', 'wali'],
  ['فل', 'fali'],
  ['وك', 'waka'],
  ['فك', 'faka'],
  ['وس', 'wasa'],
  ['فس', 'fasa'],
  ['و', 'wa'],
  ['ف', 'fa'],
  ['ب', 'bi'],
  ['ل', 'li'],
  ['ك', 'ka'],
  ['س', 'sa'],
];

/**
 * Pronoun endings: my (ـي), your (ـك), his (ـه), her (ـها), our/us (ـنا),
 * their (ـهم), your plural (ـكم), me (ـني). ـك is read "-ak"; it's "-ik" when
 * speaking to a woman, which the spelling doesn't show.
 */
export const ENCLITICS: ReadonlyArray<readonly [letters: string, sound: string]> = [
  ['ها', 'haː'],
  ['نا', 'naː'],
  ['هم', 'hum'],
  ['كم', 'kum'],
  // ـي before ـني, so the longer word wins: حنيني is حنين + ي, not حني + ني.
  ['ي', 'iː'],
  ['ني', 'niː'],
  ['ك', 'ak'],
  ['ه', 'uh'],
];

/** Arabic roots have three letters, so a shorter remainder after a prefix is too likely a coincidence. */
const MIN_BASE_LETTERS = 3;
/** Words the article or an ending attaches to can be shorter (الحب, حبك). */
const MIN_STEM_LETTERS = 2;
/** How many prefixes, articles and endings one word may be taken apart into. */
const MAX_PARTS = 3;

/** A prefix's sound joined to a word's; "the" (ال) loses its vowel after one: wa + aʃʃams → waʃʃams. */
export function withProclitic(sound: string, base: string, baseIpa: string): string {
  return base.startsWith('ال') && baseIpa.startsWith('a')
    ? sound + baseIpa.slice(1)
    : sound + baseIpa;
}

/** The article before a word: al-qamar, but aʃ-ʃams (and lil-, liʃ-ʃ- for لل). */
export function withArticle(sound: 'a' | 'li', baseIpa: string): string {
  const sun = SUN_LETTERS.find((c) => baseIpa.startsWith(c));
  return sound + (sun ?? 'l') + baseIpa;
}

const find = (words: Words, key: string) =>
  commonVariants(key)
    .map((k) => words.get(k))
    .find((ipa) => ipa !== undefined);

/**
 * A word's pronunciation: as written, as a common variant spelling, or taken
 * apart into a listed word plus prefixes (و ب ل…), the article (ال) and pronoun
 * endings (ـي ـك ـها…): والشمس = و + الشمس, حبيبتي = حبيبة + ي.
 * `key` must already be lowercased and stripped of vowel marks.
 */
export function lookupArabic(
  words: Words,
  key: string,
  depth = 0,
  /** Results of inner lookups, for many lookups against an unchanging list (the build script). */
  memo?: Map<string, string | undefined>,
): string | undefined {
  const memoKey = `${depth} ${key}`;
  if (memo?.has(memoKey)) return memo.get(memoKey);
  const result = lookupUncached(words, key, depth, memo);
  memo?.set(memoKey, result);
  return result;
}

function lookupUncached(
  words: Words,
  key: string,
  depth: number,
  memo: Map<string, string | undefined> | undefined,
): string | undefined {
  const direct = find(words, key);
  if (direct !== undefined) return direct;

  if (depth < MAX_PARTS) {
    for (const [letters, sound] of [
      ['لل', 'li'],
      ['ال', 'a'],
    ] as const) {
      if (!key.startsWith(letters) || key.length - letters.length < MIN_STEM_LETTERS) continue;
      const base = lookupArabic(words, key.slice(letters.length), depth + 1, memo);
      if (base !== undefined) return withArticle(sound, base);
    }

    for (const [letters, sound] of ENCLITICS) {
      if (!key.endsWith(letters) || key.length - letters.length < MIN_STEM_LETTERS) continue;
      const stem = key.slice(0, -letters.length);
      const base = lookupArabic(words, stem, depth + 1, memo);
      if (base !== undefined) return base + sound;
      // A word ending in ة spells it ت before an ending: حبيبة → حبيبتي (ħabiːba-t-iː).
      if (stem.endsWith('ت')) {
        const feminine = lookupArabic(words, `${stem.slice(0, -1)}ة`, depth + 1, memo);
        if (feminine?.endsWith('a')) return `${feminine}t${sound}`;
      }
    }

    for (const [letters, sound] of PROCLITICS) {
      if (!key.startsWith(letters) || key.length - letters.length < MIN_BASE_LETTERS) continue;
      const rest = key.slice(letters.length);
      const base = lookupArabic(words, rest, depth + 1, memo);
      if (base !== undefined) return withProclitic(sound, rest, base);
    }
  }

  return swappedEnding(key)
    .map((k) => words.get(k))
    .find((ipa) => ipa !== undefined);
}

/**
 * Puts a word's vowel marks back after splitting its bare letters into pieces:
 * each mark stays with the letter before it.
 */
export function restoreArabicMarks(original: string, pieces: readonly string[]): string[] {
  const chars = Array.from(original);
  const result: string[] = [];
  let i = 0;
  for (const piece of pieces) {
    let out = '';
    for (const letter of Array.from(piece)) {
      while (i < chars.length && isArabicMark(chars[i]!)) out += chars[i++];
      out += chars[i++] ?? letter;
      while (i < chars.length && isArabicMark(chars[i]!)) out += chars[i++];
    }
    result.push(out);
  }
  // Anything left over (trailing marks) belongs to the last piece.
  if (result.length && i < chars.length) result[result.length - 1] += chars.slice(i).join('');
  return result;
}
